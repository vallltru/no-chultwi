package com.nochultwi.backend.global.security.admin;

import com.nochultwi.backend.domain.admin.entity.Admin;
import com.nochultwi.backend.domain.admin.entity.AdminRole;
import com.nochultwi.backend.global.error.BusinessException;
import com.nochultwi.backend.global.error.ErrorCode;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneId;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JwtTokenProviderTest {

    private static final String TEST_SECRET = "nochultwi-unit-test-jwt-secret-key-2026-32bytes";
    private static final String OTHER_SECRET = "another-secret-key-at-least-32-bytes-long-2026";
    private static final ZoneId KST = ZoneId.of("Asia/Seoul");
    private static final Instant FIXED_INSTANT = Instant.parse("2026-12-02T01:00:00Z");

    @Test
    @DisplayName("유효한 관리자 정보로 JWT를 발급하고 고정 시계 기준으로 검증·파싱한다")
    void createAndParseToken() {
        Clock fixedClock = Clock.fixed(FIXED_INSTANT, KST);
        JwtProperties properties = new JwtProperties(TEST_SECRET, 7200L);
        JwtTokenProvider provider = new JwtTokenProvider(properties, fixedClock);

        Admin admin = createAdmin(7L, "prof_kim", "김교수");
        JwtTokenProvider.TokenResult tokenResult = provider.createAccessToken(admin);

        assertThat(tokenResult.accessToken()).isNotBlank();
        OffsetDateTime expectedExpiresAt = FIXED_INSTANT.plusSeconds(7200L).atZone(KST).toOffsetDateTime();
        assertThat(tokenResult.expiresAt()).isEqualTo(expectedExpiresAt);

        AdminPrincipal principal = provider.parseAndValidate(tokenResult.accessToken());
        assertThat(principal.id()).isEqualTo(7L);
        assertThat(principal.loginId()).isEqualTo("prof_kim");
        assertThat(principal.name()).isEqualTo("김교수");
        assertThat(principal.role()).isEqualTo(AdminRole.ROLE_ADMIN);
    }

    @Test
    @DisplayName("만료 시간이 지난 JWT 검증 시 401 UNAUTHORIZED BusinessException을 던진다")
    void expiredTokenThrowsUnauthorized() {
        Clock issueClock = Clock.fixed(FIXED_INSTANT, KST);
        JwtProperties properties = new JwtProperties(TEST_SECRET, 60L);
        JwtTokenProvider issuer = new JwtTokenProvider(properties, issueClock);

        Admin admin = createAdmin(1L, "admin", "관리자");
        String token = issuer.createAccessToken(admin).accessToken();

        Clock expiredClock = Clock.fixed(FIXED_INSTANT.plusSeconds(61L), KST);
        JwtTokenProvider verifier = new JwtTokenProvider(properties, expiredClock);

        assertThatThrownBy(() -> verifier.parseAndValidate(token))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> assertThat(((BusinessException) ex).getErrorCode()).isEqualTo(ErrorCode.UNAUTHORIZED));
    }

    @Test
    @DisplayName("서명이 다르거나 변조되거나 형식이 깨진 JWT 검증 시 401 UNAUTHORIZED를 던진다")
    void invalidOrTamperedTokenThrowsUnauthorized() {
        Clock fixedClock = Clock.fixed(FIXED_INSTANT, KST);
        JwtTokenProvider issuer = new JwtTokenProvider(new JwtProperties(TEST_SECRET, 7200L), fixedClock);
        JwtTokenProvider otherSecretVerifier = new JwtTokenProvider(new JwtProperties(OTHER_SECRET, 7200L), fixedClock);

        Admin admin = createAdmin(1L, "admin", "관리자");
        String token = issuer.createAccessToken(admin).accessToken();
        String tamperedToken = token.substring(0, token.length() - 4) + "abcd";

        assertThatThrownBy(() -> otherSecretVerifier.parseAndValidate(token))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> assertThat(((BusinessException) ex).getErrorCode()).isEqualTo(ErrorCode.UNAUTHORIZED));

        assertThatThrownBy(() -> issuer.parseAndValidate(tamperedToken))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> assertThat(((BusinessException) ex).getErrorCode()).isEqualTo(ErrorCode.UNAUTHORIZED));

        assertThatThrownBy(() -> issuer.parseAndValidate("not-a-jwt-token"))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> assertThat(((BusinessException) ex).getErrorCode()).isEqualTo(ErrorCode.UNAUTHORIZED));
    }

    @Test
    @DisplayName("JwtProperties는 빈 시크릿, 32바이트 미만 시크릿, 0 이하 만료시간을 기동 시 거부한다")
    void jwtPropertiesRejectsInvalidConfiguration() {
        assertThatThrownBy(() -> new JwtProperties("", 7200L))
                .isInstanceOf(IllegalStateException.class);

        assertThatThrownBy(() -> new JwtProperties("   ", 7200L))
                .isInstanceOf(IllegalStateException.class);

        assertThatThrownBy(() -> new JwtProperties("short-secret-under-32-bytes", 7200L))
                .isInstanceOf(IllegalStateException.class);

        assertThatThrownBy(() -> new JwtProperties(TEST_SECRET, 0L))
                .isInstanceOf(IllegalStateException.class);

        assertThatThrownBy(() -> new JwtProperties(TEST_SECRET, -10L))
                .isInstanceOf(IllegalStateException.class);
    }

    private Admin createAdmin(Long id, String loginId, String name) {
        Admin admin = Admin.builder()
                .loginId(loginId)
                .passwordHash("$2a$10$dummyhashvalue")
                .name(name)
                .role(AdminRole.ROLE_ADMIN)
                .isActive(true)
                .build();
        ReflectionTestUtils.setField(admin, "id", id);
        return admin;
    }
}
