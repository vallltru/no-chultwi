package com.nochultwi.backend.domain.admin;

import com.nochultwi.backend.domain.admin.dto.AdminLoginRequest;
import com.nochultwi.backend.domain.admin.entity.Admin;
import com.nochultwi.backend.domain.admin.entity.AdminRole;
import com.nochultwi.backend.domain.admin.repository.AdminRepository;
import com.nochultwi.backend.domain.device.entity.Device;
import com.nochultwi.backend.domain.device.repository.DeviceRepository;
import com.nochultwi.backend.global.filter.RequestIdFilter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@ActiveProfiles({"local", "test"})
@Transactional
class AdminAuthIntegrationTest {

    private static final String LOGIN_ID = "admin_it";
    private static final String RAW_PASSWORD = "AdminPassword2026!";
    private static final String INACTIVE_LOGIN_ID = "admin_disabled";
    private static final String DEVICE_ID = "kiosk-21-208";
    private static final String DEVICE_RAW_KEY = "nctkey-21-208!";

    @Autowired
    private WebApplicationContext context;

    @Autowired
    private RequestIdFilter requestIdFilter;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AdminRepository adminRepository;

    @Autowired
    private DeviceRepository deviceRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    private MockMvc mockMvc;
    private Admin activeAdmin;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.webAppContextSetup(context)
                .addFilters(requestIdFilter)
                .apply(springSecurity())
                .build();

        adminRepository.deleteAll();
        deviceRepository.deleteAll();

        activeAdmin = adminRepository.save(Admin.builder()
                .loginId(LOGIN_ID)
                .passwordHash(passwordEncoder.encode(RAW_PASSWORD))
                .name("노창배 교수")
                .role(AdminRole.ROLE_ADMIN)
                .isActive(true)
                .build());

        adminRepository.save(Admin.builder()
                .loginId(INACTIVE_LOGIN_ID)
                .passwordHash(passwordEncoder.encode(RAW_PASSWORD))
                .name("비활성 관리자")
                .role(AdminRole.ROLE_ADMIN)
                .isActive(false)
                .build());

        deviceRepository.save(Device.builder()
                .deviceId(DEVICE_ID)
                .deviceKeyHash(passwordEncoder.encode(DEVICE_RAW_KEY))
                .name("21-208호 단말기")
                .courseId("21-208")
                .isActive(true)
                .build());
    }

    @Test
    @DisplayName("1. 유효한 관리자 계정으로 로그인 시 200 OK와 Bearer JWT, 관리자 프로필을 반환한다")
    void loginSuccessReturnsBearerJwtAndProfile() throws Exception {
        AdminLoginRequest request = new AdminLoginRequest(LOGIN_ID, RAW_PASSWORD);

        MvcResult result = mockMvc.perform(post("/api/v1/admin/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(header().exists(RequestIdFilter.HEADER_NAME))
                .andExpect(jsonPath("$.tokenType").value("Bearer"))
                .andExpect(jsonPath("$.accessToken").isNotEmpty())
                .andExpect(jsonPath("$.expiresAt").isNotEmpty())
                .andExpect(jsonPath("$.admin.id").value(activeAdmin.getId()))
                .andExpect(jsonPath("$.admin.loginId").value(LOGIN_ID))
                .andExpect(jsonPath("$.admin.name").value("노창배 교수"))
                .andExpect(jsonPath("$.admin.role").value("ROLE_ADMIN"))
                .andReturn();

        String body = result.getResponse().getContentAsString();
        assertThat(body).doesNotContain(RAW_PASSWORD);
        assertThat(body).doesNotContain(activeAdmin.getPasswordHash());
    }

    @Test
    @DisplayName("2. 비밀번호가 틀리면 401 UNAUTHORIZED를 반환하고 비밀번호를 응답에 노출하지 않는다")
    void wrongPasswordReturns401() throws Exception {
        AdminLoginRequest request = new AdminLoginRequest(LOGIN_ID, "WrongPass123!");

        MvcResult result = mockMvc.perform(post("/api/v1/admin/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
                .andExpect(jsonPath("$.message").value("아이디 또는 비밀번호가 올바르지 않습니다."))
                .andReturn();

        assertThat(result.getResponse().getContentAsString()).doesNotContain("WrongPass123!");
    }

    @Test
    @DisplayName("3. 존재하지 않는 아이디로 로그인 시에도 비밀번호 오류와 동일한 401 UNAUTHORIZED 메시지를 반환한다")
    void unknownLoginIdReturnsSame401Message() throws Exception {
        AdminLoginRequest request = new AdminLoginRequest("non_existent_admin", RAW_PASSWORD);

        mockMvc.perform(post("/api/v1/admin/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
                .andExpect(jsonPath("$.message").value("아이디 또는 비밀번호가 올바르지 않습니다."));
    }

    @Test
    @DisplayName("4. 비활성화된 관리자 계정은 로그인 시 401 UNAUTHORIZED를 반환한다")
    void inactiveAdminLoginReturns401() throws Exception {
        AdminLoginRequest request = new AdminLoginRequest(INACTIVE_LOGIN_ID, RAW_PASSWORD);

        mockMvc.perform(post("/api/v1/admin/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    @DisplayName("5. 빈 아이디 또는 비밀번호 요청 시 400 INVALID_REQUEST를 반환하며 입력값을 되돌려주지 않는다")
    void blankLoginFieldsReturn400() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/admin/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"loginId\":\"\",\"password\":\"secret-should-not-leak\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"))
                .andExpect(jsonPath("$.errors.length()").value(1))
                .andReturn();

        assertThat(result.getResponse().getContentAsString()).doesNotContain("secret-should-not-leak");

        mockMvc.perform(post("/api/v1/admin/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"loginId\":\"   \",\"password\":\"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"))
                .andExpect(jsonPath("$.errors.length()").value(2));
    }

    @Test
    @DisplayName("6. 유효한 Bearer JWT로 /api/v1/admin/auth/me 호출 시 200 OK와 관리자 프로필을 반환한다")
    void validJwtCallsMeEndpoint() throws Exception {
        String accessToken = loginAndGetAccessToken();

        mockMvc.perform(get("/api/v1/admin/auth/me")
                        .header("Authorization", "Bearer " + accessToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(activeAdmin.getId()))
                .andExpect(jsonPath("$.loginId").value(LOGIN_ID))
                .andExpect(jsonPath("$.name").value("노창배 교수"))
                .andExpect(jsonPath("$.role").value("ROLE_ADMIN"));
    }

    @Test
    @DisplayName("7. Authorization 헤더 없이 /api/v1/admin/auth/me 호출 시 401 UNAUTHORIZED를 반환한다")
    void missingAuthorizationHeaderReturns401() throws Exception {
        mockMvc.perform(get("/api/v1/admin/auth/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
                .andExpect(header().exists(RequestIdFilter.HEADER_NAME));
    }

    @Test
    @DisplayName("8. 형식이 잘못되었거나 Bearer가 아니거나 변조된 토큰으로 /me 호출 시 401 UNAUTHORIZED를 반환한다")
    void malformedOrTamperedAuthorizationHeaderReturns401() throws Exception {
        String validToken = loginAndGetAccessToken();
        String tamperedToken = validToken.substring(0, validToken.length() - 4) + "zzzz";

        mockMvc.perform(get("/api/v1/admin/auth/me")
                        .header("Authorization", "Basic dXNlcjpwYXNz"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        mockMvc.perform(get("/api/v1/admin/auth/me")
                        .header("Authorization", "Bearer "))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        mockMvc.perform(get("/api/v1/admin/auth/me")
                        .header("Authorization", "Bearer " + tamperedToken))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    @DisplayName("9. 토큰 발급 후 관리자가 비활성화되면 기존 유효 JWT로 /me 호출 시 401 UNAUTHORIZED를 반환한다")
    void deactivatedAdminAfterTokenIssuanceReturns401() throws Exception {
        String accessToken = loginAndGetAccessToken();

        activeAdmin.deactivate();
        adminRepository.saveAndFlush(activeAdmin);

        mockMvc.perform(get("/api/v1/admin/auth/me")
                        .header("Authorization", "Bearer " + accessToken))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    @DisplayName("10. 단말기 인증 헤더(X-Device-Id, X-Device-Key)로 관리자 경로(/me) 호출 시 401 UNAUTHORIZED를 반환한다")
    void deviceHeadersCannotAccessAdminEndpoint() throws Exception {
        mockMvc.perform(get("/api/v1/admin/auth/me")
                        .header("X-Device-Id", DEVICE_ID)
                        .header("X-Device-Key", DEVICE_RAW_KEY))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    @DisplayName("11. ROLE_ADMIN이 아닌 인증된 사용자(USER/DEVICE)가 관리자 경로 호출 시 403 ADMIN_REQUIRED를 반환한다")
    void nonAdminAuthenticatedUserReturns403AdminRequired() throws Exception {
        mockMvc.perform(get("/api/v1/admin/auth/me").with(user("student").roles("USER")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ADMIN_REQUIRED"));

        mockMvc.perform(get("/api/v1/admin/auth/me").with(user("kiosk").roles("DEVICE")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ADMIN_REQUIRED"));
    }

    @Test
    @DisplayName("12. 유효한 관리자 JWT로 키오스크 경로 호출 시 401 DEVICE_UNAUTHORIZED를 반환한다")
    void adminJwtCannotAccessKioskEndpoint() throws Exception {
        String accessToken = loginAndGetAccessToken();

        mockMvc.perform(get("/api/v1/kiosk/courses/30000-03/current-session")
                        .header("Authorization", "Bearer " + accessToken))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("DEVICE_UNAUTHORIZED"));
    }

    @Test
    @DisplayName("13. 만료·오염된 Authorization 헤더를 함께 보내도 로그인 엔드포인트(/login)는 정상 성공(200 OK)한다")
    void staleBearerHeaderOnLoginStillSucceeds() throws Exception {
        AdminLoginRequest request = new AdminLoginRequest(LOGIN_ID, RAW_PASSWORD);

        mockMvc.perform(post("/api/v1/admin/auth/login")
                        .header("Authorization", "Bearer broken.stale.token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tokenType").value("Bearer"))
                .andExpect(jsonPath("$.accessToken").isNotEmpty());
    }

    private String loginAndGetAccessToken() throws Exception {
        AdminLoginRequest request = new AdminLoginRequest(LOGIN_ID, RAW_PASSWORD);
        MvcResult result = mockMvc.perform(post("/api/v1/admin/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode jsonNode = objectMapper.readTree(result.getResponse().getContentAsString());
        return jsonNode.get("accessToken").asString();
    }
}
