package com.nochultwi.backend.domain.admin.dto;

import com.nochultwi.backend.domain.admin.entity.Admin;
import com.nochultwi.backend.global.security.admin.AdminPrincipal;

public record AdminProfileDto(
        Long id,
        String loginId,
        String name,
        String role
) {
    public static AdminProfileDto from(Admin admin) {
        return new AdminProfileDto(
                admin.getId(),
                admin.getLoginId(),
                admin.getName(),
                admin.getRole().name()
        );
    }

    public static AdminProfileDto from(AdminPrincipal principal) {
        return new AdminProfileDto(
                principal.id(),
                principal.loginId(),
                principal.name(),
                principal.role().name()
        );
    }
}
