package com.nochultwi.backend.domain.attendance.dto;

public record AdminAttendanceSummaryDto(
        int total,
        int present,
        int late,
        int pending,
        int absent
) {
}
