package com.nochultwi.backend.domain.admin.service;

import com.nochultwi.backend.domain.admin.dto.AdminLoginRequest;
import com.nochultwi.backend.domain.admin.dto.AdminLoginResponse;
import com.nochultwi.backend.domain.admin.entity.Admin;
import com.nochultwi.backend.domain.admin.repository.AdminRepository;
import com.nochultwi.backend.global.error.BusinessException;
import com.nochultwi.backend.global.error.ErrorCode;
import com.nochultwi.backend.global.security.admin.JwtTokenProvider;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class AdminAuthService {

    // 타이밍 공격 방지용 더미 해시
    private static final String DUMMY_PASSWORD_HASH =
            "$2a$10$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ0123456";

    private final AdminRepository adminRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenProvider jwtTokenProvider;

    public AdminLoginResponse login(AdminLoginRequest request) {
        String normalizedLoginId = request.loginId().trim();
        Admin admin = adminRepository.findByLoginId(normalizedLoginId).orElse(null);

        String hashToCheck = (admin != null) ? admin.getPasswordHash() : DUMMY_PASSWORD_HASH;
        boolean matches = passwordEncoder.matches(request.password(), hashToCheck);

        if (admin == null || !admin.isActive() || !matches) {
            log.warn("Admin login failed: loginId={}", normalizedLoginId);
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "아이디 또는 비밀번호가 올바르지 않습니다.");
        }

        JwtTokenProvider.TokenResult tokenResult = jwtTokenProvider.createAccessToken(admin);
        log.info("Admin login succeeded: adminId={}, loginId={}", admin.getId(), admin.getLoginId());
        return AdminLoginResponse.bearer(tokenResult.accessToken(), tokenResult.expiresAt(), admin);
    }
}
