package com.nochultwi.backend.global.security.admin;

import com.nochultwi.backend.domain.admin.entity.Admin;
import com.nochultwi.backend.domain.admin.repository.AdminRepository;
import com.nochultwi.backend.global.error.BusinessException;
import com.nochultwi.backend.global.error.ErrorCode;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerExceptionResolver;

import java.io.IOException;

@Slf4j
@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    public static final String AUTHORIZATION_HEADER = "Authorization";
    public static final String BEARER_PREFIX = "Bearer ";
    private static final String ADMIN_PATH_PREFIX = "/api/v1/admin";
    private static final String ADMIN_LOGIN_PATH = "/api/v1/admin/auth/login";

    private final JwtTokenProvider jwtTokenProvider;
    private final AdminRepository adminRepository;
    private final HandlerExceptionResolver handlerExceptionResolver;

    public JwtAuthenticationFilter(
            JwtTokenProvider jwtTokenProvider,
            AdminRepository adminRepository,
            @Qualifier("handlerExceptionResolver") HandlerExceptionResolver handlerExceptionResolver) {
        this.jwtTokenProvider = jwtTokenProvider;
        this.adminRepository = adminRepository;
        this.handlerExceptionResolver = handlerExceptionResolver;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        String uri = request.getRequestURI();

        if (!isAdminProtectedPath(uri) || (HttpMethod.POST.matches(request.getMethod()) && ADMIN_LOGIN_PATH.equals(uri))) {
            filterChain.doFilter(request, response);
            return;
        }

        String authHeader = request.getHeader(AUTHORIZATION_HEADER);
        if (!StringUtils.hasText(authHeader)) {
            filterChain.doFilter(request, response);
            return;
        }

        try {
            authenticateAdmin(authHeader);
            filterChain.doFilter(request, response);
        } catch (BusinessException ex) {
            log.warn("Admin authentication failed: uri={}, code={}", uri, ex.getErrorCode());
            handlerExceptionResolver.resolveException(request, response, null, ex);
        } catch (Exception ex) {
            log.error("Unexpected error in admin authentication: uri={}", uri, ex);
            handlerExceptionResolver.resolveException(request, response, null, ex);
        }
    }

    private boolean isAdminProtectedPath(String uri) {
        return uri.equals(ADMIN_PATH_PREFIX) || uri.startsWith(ADMIN_PATH_PREFIX + "/");
    }

    private void authenticateAdmin(String authHeader) {
        if (!authHeader.startsWith(BEARER_PREFIX)) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "유효한 Bearer 토큰 형식이 아닙니다.");
        }

        String token = authHeader.substring(BEARER_PREFIX.length()).trim();
        if (!StringUtils.hasText(token)) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "인증 토큰이 비어 있습니다.");
        }

        AdminPrincipal parsed = jwtTokenProvider.parseAndValidate(token);
        Admin admin = adminRepository.findById(parsed.id()).orElse(null);

        if (admin == null || !admin.isActive()) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED, "유효하지 않거나 비활성화된 관리자 계정입니다.");
        }

        AdminPrincipal principal = new AdminPrincipal(
                admin.getId(),
                admin.getLoginId(),
                admin.getName(),
                admin.getRole()
        );

        UsernamePasswordAuthenticationToken authentication =
                new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities());
        SecurityContextHolder.getContext().setAuthentication(authentication);

        log.debug("Admin authenticated successfully: adminId={}, loginId={}", admin.getId(), admin.getLoginId());
    }
}
