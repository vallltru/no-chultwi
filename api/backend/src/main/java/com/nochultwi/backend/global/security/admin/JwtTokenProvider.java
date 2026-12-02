package com.nochultwi.backend.global.security.admin;

import com.nochultwi.backend.domain.admin.entity.Admin;
import com.nochultwi.backend.domain.admin.entity.AdminRole;
import com.nochultwi.backend.global.error.BusinessException;
import com.nochultwi.backend.global.error.ErrorCode;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.SignatureAlgorithm;
import io.jsonwebtoken.security.Keys;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Date;

@Slf4j
@Component
@EnableConfigurationProperties(JwtProperties.class)
public class JwtTokenProvider {

    private static final String CLAIM_LOGIN_ID = "loginId";
    private static final String CLAIM_NAME = "name";
    private static final String CLAIM_ROLE = "role";

    private final JwtProperties properties;
    private final Clock clock;
    private final SecretKey signingKey;

    public JwtTokenProvider(JwtProperties properties, Clock clock) {
        this.properties = properties;
        this.clock = clock;
        this.signingKey = Keys.hmacShaKeyFor(properties.secret().getBytes(StandardCharsets.UTF_8));
    }

    public TokenResult createAccessToken(Admin admin) {
        Instant now = clock.instant();
        Instant expiresAt = now.plusSeconds(properties.expirationSeconds());

        String accessToken = Jwts.builder()
                .setSubject(String.valueOf(admin.getId()))
                .claim(CLAIM_LOGIN_ID, admin.getLoginId())
                .claim(CLAIM_NAME, admin.getName())
                .claim(CLAIM_ROLE, admin.getRole().name())
                .setIssuedAt(Date.from(now))
                .setExpiration(Date.from(expiresAt))
                .signWith(signingKey, SignatureAlgorithm.HS256)
                .compact();

        OffsetDateTime expiresAtOffset = expiresAt.atZone(clock.getZone()).toOffsetDateTime();
        return new TokenResult(accessToken, expiresAtOffset);
    }

    public AdminPrincipal parseAndValidate(String token) {
        try {
            Claims claims = Jwts.parserBuilder()
                    .setSigningKey(signingKey)
                    .setClock(() -> Date.from(clock.instant()))
                    .build()
                    .parseClaimsJws(token)
                    .getBody();

            String subject = claims.getSubject();
            String loginId = claims.get(CLAIM_LOGIN_ID, String.class);
            String name = claims.get(CLAIM_NAME, String.class);
            String roleClaim = claims.get(CLAIM_ROLE, String.class);

            if (!StringUtils.hasText(subject)
                    || !StringUtils.hasText(loginId)
                    || !StringUtils.hasText(name)
                    || !StringUtils.hasText(roleClaim)) {
                throw new BusinessException(ErrorCode.UNAUTHORIZED, "유효하지 않은 인증 토큰입니다.");
            }

            Long id = Long.parseLong(subject);
            AdminRole role = AdminRole.valueOf(roleClaim);
            return new AdminPrincipal(id, loginId, name, role);
        } catch (ExpiredJwtException ex) {
            log.warn("JWT validation failed: token expired");
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "인증 토큰이 만료되었습니다. 다시 로그인해 주세요.");
        } catch (BusinessException ex) {
            throw ex;
        } catch (JwtException | IllegalArgumentException ex) {
            log.warn("JWT validation failed: type={}", ex.getClass().getSimpleName());
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "유효하지 않은 인증 토큰입니다.");
        }
    }

    public record TokenResult(String accessToken, OffsetDateTime expiresAt) {
    }
}
