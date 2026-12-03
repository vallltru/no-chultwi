package com.nochultwi.backend.domain.attendance.dto;

import java.time.OffsetDateTime;
import java.util.List;

public record AdminAttendanceListResponse(
        String sessionId,
        OffsetDateTime serverTime,
        AdminAttendanceSummaryDto summary,
        List<AdminAttendanceItemDto> items,
        int page,
        int size,
        long totalElements
) {
}
