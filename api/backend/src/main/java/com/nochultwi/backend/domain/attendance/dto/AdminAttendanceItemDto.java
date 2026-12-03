package com.nochultwi.backend.domain.attendance.dto;

import com.nochultwi.backend.domain.attendance.entity.AttendanceRecord;
import com.nochultwi.backend.domain.attendance.entity.AttendanceSource;
import com.nochultwi.backend.domain.attendance.entity.AttendanceStatus;
import com.nochultwi.backend.domain.student.dto.EnrolledStudentDto;

import java.time.OffsetDateTime;

public record AdminAttendanceItemDto(
        Long studentId,
        String name,
        String studentNumber,
        AttendanceStatus status,
        OffsetDateTime checkedInAt,
        AttendanceSource source,
        OffsetDateTime updatedAt
) {
    public static AdminAttendanceItemDto from(
            EnrolledStudentDto student,
            AttendanceRecord record,
            OffsetDateTime now,
            OffsetDateTime closeAt
    ) {
        if (record != null) {
            return new AdminAttendanceItemDto(
                    student.studentId(),
                    student.name(),
                    student.studentNumber(),
                    record.getStatus(),
                    record.getCheckedInAt(),
                    record.getSource(),
                    record.getCorrectedAt()
            );
        }

        AttendanceStatus autoStatus = now.isBefore(closeAt)
                ? AttendanceStatus.PENDING
                : AttendanceStatus.ABSENT;

        return new AdminAttendanceItemDto(
                student.studentId(),
                student.name(),
                student.studentNumber(),
                autoStatus,
                null,
                AttendanceSource.AUTO,
                null
        );
    }
}
