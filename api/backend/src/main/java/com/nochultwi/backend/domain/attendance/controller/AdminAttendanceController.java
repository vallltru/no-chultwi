package com.nochultwi.backend.domain.attendance.controller;

import com.nochultwi.backend.domain.attendance.dto.AdminAttendanceItemDto;
import com.nochultwi.backend.domain.attendance.dto.AdminAttendanceListResponse;
import com.nochultwi.backend.domain.attendance.dto.AdminAttendancePatchRequest;
import com.nochultwi.backend.domain.attendance.entity.AttendanceStatus;
import com.nochultwi.backend.domain.attendance.service.AdminAttendanceService;
import com.nochultwi.backend.global.security.admin.AdminPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin/sessions")
@RequiredArgsConstructor
public class AdminAttendanceController {

    private final AdminAttendanceService adminAttendanceService;

    @GetMapping("/{sessionId}/attendances")
    public ResponseEntity<AdminAttendanceListResponse> getSessionAttendances(
            @PathVariable String sessionId,
            @RequestParam(required = false) String query,
            @RequestParam(required = false) AttendanceStatus status,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        return ResponseEntity.ok(
                adminAttendanceService.getSessionAttendances(sessionId, query, status, page, size)
        );
    }

    @PatchMapping("/{sessionId}/attendances/{studentId}")
    public ResponseEntity<AdminAttendanceItemDto> patchAttendance(
            @PathVariable String sessionId,
            @PathVariable Long studentId,
            @Valid @RequestBody AdminAttendancePatchRequest request,
            @AuthenticationPrincipal AdminPrincipal principal) {
        return ResponseEntity.ok(
                adminAttendanceService.patchAttendance(sessionId, studentId, request, principal)
        );
    }
}
