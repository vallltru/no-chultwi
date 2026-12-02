package com.nochultwi.backend.domain.admin.data;

import com.nochultwi.backend.domain.admin.entity.Admin;
import com.nochultwi.backend.domain.admin.entity.AdminRole;
import com.nochultwi.backend.domain.admin.repository.AdminRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

/**
 * 로컬 개발 환경에서 환경변수(app.admin.init.*)가 명시된 경우에만 초기 관리자 계정을 생성합니다.
 * 소스 코드나 설정 파일에는 평문 비밀번호를 포함하지 않습니다.
 */
@Slf4j
@Component
@Profile("(local | default) & !test")
@Order(20)
@RequiredArgsConstructor
public class AdminBootstrapInitializer implements CommandLineRunner {

    private final AdminRepository adminRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${app.admin.init.login-id:}")
    private String initLoginId;

    @Value("${app.admin.init.password:}")
    private String initPassword;

    @Value("${app.admin.init.name:관리자}")
    private String initName;

    @Override
    @Transactional
    public void run(String... args) {
        if (!StringUtils.hasText(initLoginId) || !StringUtils.hasText(initPassword)) {
            log.info("Admin bootstrap credentials are not configured. Skipping local admin initialization.");
            return;
        }

        String normalizedLoginId = initLoginId.trim();
        if (adminRepository.existsByLoginId(normalizedLoginId)) {
            log.info("Admin account '{}' already exists. Skipping bootstrap.", normalizedLoginId);
            return;
        }

        String displayName = StringUtils.hasText(initName) ? initName.trim() : "관리자";
        Admin admin = Admin.builder()
                .loginId(normalizedLoginId)
                .passwordHash(passwordEncoder.encode(initPassword))
                .name(displayName)
                .role(AdminRole.ROLE_ADMIN)
                .isActive(true)
                .build();
        adminRepository.save(admin);
        log.info("Local admin account initialized: loginId={}, name={}", normalizedLoginId, displayName);
    }
}
