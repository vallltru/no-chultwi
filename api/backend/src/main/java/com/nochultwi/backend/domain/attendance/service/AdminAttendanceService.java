package com.nochultwi.backend.domain.attendance.service;

import com.nochultwi.backend.domain.attendance.dto.AdminAttendanceItemDto;
import com.nochultwi.backend.domain.attendance.dto.AdminAttendanceListResponse;
import com.nochultwi.backend.domain.attendance.dto.AdminAttendancePatchRequest;
import com.nochultwi.backend.domain.attendance.dto.AdminAttendanceSummaryDto;
import com.nochultwi.backend.domain.attendance.entity.AttendanceAuditLog;
import com.nochultwi.backend.domain.attendance.entity.AttendanceRecord;
import com.nochultwi.backend.domain.attendance.entity.AttendanceSource;
import com.nochultwi.backend.domain.attendance.entity.AttendanceStatus;
import com.nochultwi.backend.domain.attendance.repository.AttendanceAuditLogRepository;
import com.nochultwi.backend.domain.attendance.repository.AttendanceRepository;
import com.nochultwi.backend.domain.course.entity.Session;
import com.nochultwi.backend.domain.course.repository.SessionRepository;
import com.nochultwi.backend.domain.student.dto.EnrolledStudentDto;
import com.nochultwi.backend.domain.student.service.StudentService;
import com.nochultwi.backend.global.error.BusinessException;
import com.nochultwi.backend.global.error.ErrorCode;
import com.nochultwi.backend.global.security.admin.AdminPrincipal;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class AdminAttendanceService {

    private final SessionRepository sessionRepository;
    private final StudentService studentService;
    private final AttendanceRepository attendanceRepository;
    private final AttendanceAuditLogRepository attendanceAuditLogRepository;
    private final Clock clock;

    public AdminAttendanceListResponse getSessionAttendances(
            String sessionId,
            String query,
            AttendanceStatus statusFilter,
            int page,
            int size
    ) {
        Session session = sessionRepository.findBySessionId(sessionId)
                .orElseThrow(() -> new BusinessException(ErrorCode.SESSION_NOT_FOUND, "차시 정보를 찾을 수 없습니다."));

        OffsetDateTime now = OffsetDateTime.now(clock);
        List<EnrolledStudentDto> enrolledStudents = studentService.getEnrolledStudents(session.getCourseId());
        Map<Long, AttendanceRecord> recordMap = attendanceRepository.findBySessionId(sessionId)
                .stream()
                .collect(Collectors.toMap(AttendanceRecord::getStudentId, Function.identity(), (a, b) -> a));

        List<AdminAttendanceItemDto> allItems = enrolledStudents.stream()
                .map(student -> AdminAttendanceItemDto.from(student, recordMap.get(student.studentId()), now, session.getCloseAt()))
                .sorted(Comparator.comparing(AdminAttendanceItemDto::studentNumber, Comparator.nullsLast(String::compareTo))
                        .thenComparing(AdminAttendanceItemDto::studentId))
                .toList();

        AdminAttendanceSummaryDto summary = computeSummary(allItems);

        String normalizedQuery = StringUtils.hasText(query) ? query.trim().toLowerCase(Locale.ROOT) : null;
        List<AdminAttendanceItemDto> filtered = allItems.stream()
                .filter(item -> matchesQuery(item, normalizedQuery))
                .filter(item -> statusFilter == null || item.status() == statusFilter)
                .toList();

        List<AdminAttendanceItemDto> pageItems = paginate(filtered, page, size);

        return new AdminAttendanceListResponse(
                sessionId,
                now,
                summary,
                pageItems,
                page,
                size,
                filtered.size()
        );
    }

    @Transactional
    public AdminAttendanceItemDto patchAttendance(
            String sessionId,
            Long studentId,
            AdminAttendancePatchRequest request,
            AdminPrincipal principal
    ) {
        if (principal == null || principal.id() == null) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "관리자 인증 정보가 필요합니다.");
        }
        if (request.status() == AttendanceStatus.PENDING) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST, "PENDING 상태로는 직접 정정할 수 없습니다.");
        }

        String trimmedReason = request.reason().trim();

        Session session = sessionRepository.findBySessionId(sessionId)
                .orElseThrow(() -> new BusinessException(ErrorCode.SESSION_NOT_FOUND, "차시 정보를 찾을 수 없습니다."));

        EnrolledStudentDto student = studentService.getEnrolledStudent(session.getCourseId(), studentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.STUDENT_NOT_FOUND, "해당 차시의 수강생을 찾을 수 없습니다."));

        OffsetDateTime now = OffsetDateTime.now(clock);
        Optional<AttendanceRecord> existingOpt = attendanceRepository.findBySessionIdAndStudentId(sessionId, studentId);

        AttendanceStatus previousStatus;
        AttendanceRecord savedRecord;
        if (existingOpt.isPresent()) {
            AttendanceRecord existing = existingOpt.get();
            previousStatus = existing.getStatus();
            existing.applyAdminCorrection(request.status(), trimmedReason, now);
            savedRecord = attendanceRepository.save(existing);
        } else {
            previousStatus = now.isBefore(session.getCloseAt())
                    ? AttendanceStatus.PENDING
                    : AttendanceStatus.ABSENT;
            AttendanceRecord newRecord = AttendanceRecord.builder()
                    .sessionId(sessionId)
                    .studentId(studentId)
                    .status(request.status())
                    .source(AttendanceSource.ADMIN)
                    .checkedInAt(null)
                    .isManualOverride(true)
                    .overrideReason(trimmedReason)
                    .correctedAt(now)
                    .build();
            savedRecord = attendanceRepository.save(newRecord);
        }

        attendanceAuditLogRepository.save(AttendanceAuditLog.builder()
                .sessionId(sessionId)
                .studentId(studentId)
                .adminId(principal.id())
                .previousStatus(previousStatus)
                .newStatus(request.status())
                .reason(trimmedReason)
                .correctedAt(now)
                .build());

        log.info("Admin corrected attendance: sessionId={}, studentId={}, adminId={}, previousStatus={}, newStatus={}",
                sessionId, studentId, principal.id(), previousStatus, request.status());

        return AdminAttendanceItemDto.from(student, savedRecord, now, session.getCloseAt());
    }

    private AdminAttendanceSummaryDto computeSummary(List<AdminAttendanceItemDto> allItems) {
        int present = 0;
        int late = 0;
        int pending = 0;
        int absent = 0;

        for (AdminAttendanceItemDto item : allItems) {
            switch (item.status()) {
                case PRESENT -> present++;
                case LATE -> late++;
                case PENDING -> pending++;
                case ABSENT -> absent++;
            }
        }

        return new AdminAttendanceSummaryDto(allItems.size(), present, late, pending, absent);
    }

    private boolean matchesQuery(AdminAttendanceItemDto item, String normalizedQuery) {
        if (normalizedQuery == null) {
            return true;
        }
        boolean nameMatch = item.name() != null && item.name().toLowerCase(Locale.ROOT).contains(normalizedQuery);
        boolean numberMatch = item.studentNumber() != null && item.studentNumber().toLowerCase(Locale.ROOT).contains(normalizedQuery);
        return nameMatch || numberMatch;
    }

    private List<AdminAttendanceItemDto> paginate(List<AdminAttendanceItemDto> items, int page, int size) {
        long start = (long) page * size;
        if (start >= items.size()) {
            return List.of();
        }
        int end = (int) Math.min(start + size, items.size());
        return items.subList((int) start, end);
    }
}
