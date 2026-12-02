package com.nochultwi.backend.domain.admin.dto;

import com.nochultwi.backend.domain.admin.entity.Admin;

import java.time.OffsetDateTime;

public record AdminLoginResponse(
        String tokenType,
        String accessToken,
        OffsetDateTime expiresAt,
        AdminProfileDto admin
) {
    public static AdminLoginResponse bearer(String accessToken, OffsetDateTime expiresAt, Admin admin) {
        return new AdminLoginResponse(
                "Bearer",
                accessToken,
                expiresAt,
                AdminProfileDto.from(admin)
        );
    }
}
