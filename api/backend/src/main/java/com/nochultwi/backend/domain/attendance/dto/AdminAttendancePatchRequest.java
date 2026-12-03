package com.nochultwi.backend.domain.attendance.dto;

import com.nochultwi.backend.domain.attendance.entity.AttendanceStatus;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record AdminAttendancePatchRequest(
        @NotNull(message = "출결 상태는 필수입니다.")
        AttendanceStatus status,
        @NotBlank(message = "정정 사유는 필수입니다.")
        @Size(max = 255, message = "정정 사유는 255자 이하여야 합니다.")
        String reason
) {
}
