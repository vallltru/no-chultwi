package com.nochultwi.backend.domain.admin.controller;

import com.nochultwi.backend.domain.admin.dto.AdminLoginRequest;
import com.nochultwi.backend.domain.admin.dto.AdminLoginResponse;
import com.nochultwi.backend.domain.admin.dto.AdminProfileDto;
import com.nochultwi.backend.domain.admin.service.AdminAuthService;
import com.nochultwi.backend.global.security.admin.AdminPrincipal;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin/auth")
@RequiredArgsConstructor
public class AdminAuthController {

    private final AdminAuthService adminAuthService;

    @PostMapping("/login")
    public ResponseEntity<AdminLoginResponse> login(@Valid @RequestBody AdminLoginRequest request) {
        return ResponseEntity.ok(adminAuthService.login(request));
    }

    @GetMapping("/me")
    public ResponseEntity<AdminProfileDto> me(@AuthenticationPrincipal AdminPrincipal principal) {
        return ResponseEntity.ok(AdminProfileDto.from(principal));
    }
}
