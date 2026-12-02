package com.nochultwi.backend.domain.course.service;

import com.nochultwi.backend.domain.course.dto.AdminCourseDto;
import com.nochultwi.backend.domain.course.dto.AdminSessionDto;
import com.nochultwi.backend.domain.course.port.SchoolApiPort;
import com.nochultwi.backend.domain.course.repository.SessionRepository;
import com.nochultwi.backend.domain.student.service.StudentService;
import com.nochultwi.backend.global.error.BusinessException;
import com.nochultwi.backend.global.error.ErrorCode;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;

@Slf4j
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class AdminCourseService {

    private final SessionRepository sessionRepository;
    private final StudentService studentService;
    private final SchoolApiPort schoolApiPort;
    private final Clock clock;

    public List<AdminCourseDto> getCourses() {
        Set<String> courseIds = new TreeSet<>(studentService.getEnrolledCourseIds());
        courseIds.addAll(sessionRepository.findDistinctCourseIds());

        return courseIds.stream()
                .map(courseId -> schoolApiPort.getCourseInfo(courseId)
                        .map(info -> AdminCourseDto.from(courseId, info))
                        .orElseGet(() -> AdminCourseDto.fallback(courseId)))
                .toList();
    }

    public List<AdminSessionDto> getCourseSessions(String courseId, LocalDate from, LocalDate to) {
        if (!StringUtils.hasText(courseId)) {
            throw new BusinessException(ErrorCode.INVALID_REQUEST, "강의 ID는 필수입니다.");
        }
        String trimmedCourseId = courseId.trim();

        boolean exists = studentService.hasEnrolledStudents(trimmedCourseId)
                || sessionRepository.existsByCourseId(trimmedCourseId);
        if (!exists) {
            throw new BusinessException(ErrorCode.COURSE_NOT_FOUND, "강의를 찾을 수 없습니다.");
        }

        LocalDate effectiveFrom;
        LocalDate effectiveTo;
        if (from == null && to == null) {
            LocalDate today = LocalDate.now(clock);
            effectiveFrom = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
            effectiveTo = today.with(TemporalAdjusters.nextOrSame(DayOfWeek.SUNDAY));
        } else {
            if (from != null && to != null && from.isAfter(to)) {
                throw new BusinessException(ErrorCode.INVALID_REQUEST, "조회 시작일(from)은 종료일(to)보다 늦을 수 없습니다.");
            }
            effectiveFrom = from;
            effectiveTo = to;
        }

        return sessionRepository.findByCourseIdAndDateRange(trimmedCourseId, effectiveFrom, effectiveTo)
                .stream()
                .map(AdminSessionDto::from)
                .toList();
    }
}
