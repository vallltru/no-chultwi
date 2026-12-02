package com.nochultwi.backend.domain.course;

import com.nochultwi.backend.domain.admin.dto.AdminLoginRequest;
import com.nochultwi.backend.domain.admin.entity.Admin;
import com.nochultwi.backend.domain.admin.entity.AdminRole;
import com.nochultwi.backend.domain.admin.repository.AdminRepository;
import com.nochultwi.backend.domain.course.entity.Session;
import com.nochultwi.backend.domain.course.repository.SessionRepository;
import com.nochultwi.backend.domain.student.entity.CourseEnrollment;
import com.nochultwi.backend.domain.student.entity.Student;
import com.nochultwi.backend.domain.student.repository.CourseEnrollmentRepository;
import com.nochultwi.backend.domain.student.repository.StudentRepository;
import com.nochultwi.backend.global.filter.RequestIdFilter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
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

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@ActiveProfiles({"local", "test"})
@Import(AdminCourseIntegrationTest.FixedClockConfig.class)
@Transactional
class AdminCourseIntegrationTest {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final ZoneOffset KST = ZoneOffset.of("+09:00");
    // 2026-10-22 (목) 09:00 KST -> 해당 주간: 2026-10-19 (월) ~ 2026-10-25 (일)
    private static final Instant FIXED_INSTANT = Instant.parse("2026-10-22T00:00:00Z");

    private static final String ADMIN_LOGIN_ID = "admin_course_it";
    private static final String ADMIN_PASSWORD = "AdminCoursePassword2026!";

    @Autowired
    private WebApplicationContext context;

    @Autowired
    private RequestIdFilter requestIdFilter;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AdminRepository adminRepository;

    @Autowired
    private SessionRepository sessionRepository;

    @Autowired
    private CourseEnrollmentRepository courseEnrollmentRepository;

    @Autowired
    private StudentRepository studentRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    private MockMvc mockMvc;
    private String adminToken;

    @BeforeEach
    void setUp() throws Exception {
        mockMvc = MockMvcBuilders.webAppContextSetup(context)
                .addFilters(requestIdFilter)
                .apply(springSecurity())
                .build();

        courseEnrollmentRepository.deleteAll();
        studentRepository.deleteAll();
        sessionRepository.deleteAll();
        adminRepository.deleteAll();

        adminRepository.save(Admin.builder()
                .loginId(ADMIN_LOGIN_ID)
                .passwordHash(passwordEncoder.encode(ADMIN_PASSWORD))
                .name("관리자")
                .role(AdminRole.ROLE_ADMIN)
                .isActive(true)
                .build());

        adminToken = loginAndGetAccessToken();
    }

    @Test
    @DisplayName("1. GET /api/v1/admin/courses는 수강등록과 차시에 등록된 강의를 중복 제거·정렬하여 반환한다")
    void getCoursesReturnsDistinctSortedCoursesWithFallbackInfo() throws Exception {
        Student student = saveStudent("2026920001", "김테스트");
        courseEnrollmentRepository.save(new CourseEnrollment("30000-03", student));
        saveSession("session-30000-03-w8", "30000-03", LocalDate.of(2026, 10, 22), 8, 1, 9);
        saveSession("session-cs101-w8", "CS101-01", LocalDate.of(2026, 10, 22), 8, 1, 10);

        mockMvc.perform(get("/api/v1/admin/courses")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].courseId").value("30000-03"))
                .andExpect(jsonPath("$[0].courseCode").value("30000"))
                .andExpect(jsonPath("$[0].name").value("창의공학기초설계(03)"))
                .andExpect(jsonPath("$[1].courseId").value("CS101-01"))
                .andExpect(jsonPath("$[1].courseCode").value("CS101"))
                .andExpect(jsonPath("$[1].name").value("CS101-01"));
    }

    @Test
    @DisplayName("2. 등록된 강의가 없으면 GET /api/v1/admin/courses는 200 OK와 빈 배열을 반환한다")
    void getCoursesReturnsEmptyListWhenNoCoursesExist() throws Exception {
        mockMvc.perform(get("/api/v1/admin/courses")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    @DisplayName("3. from/to 미지정 시 서버 시각 기준 현재 주간(월~일) 차시만 날짜·시각·차시순으로 반환한다")
    void getCourseSessionsDefaultsToCurrentWeekInclusive() throws Exception {
        saveSession("session-prev-sun", "30000-03", LocalDate.of(2026, 10, 18), 7, 1, 9);
        saveSession("session-mon", "30000-03", LocalDate.of(2026, 10, 19), 8, 1, 9);
        saveSession("session-thu-2", "30000-03", LocalDate.of(2026, 10, 22), 8, 2, 11);
        saveSession("session-thu-1", "30000-03", LocalDate.of(2026, 10, 22), 8, 1, 9);
        saveSession("session-sun", "30000-03", LocalDate.of(2026, 10, 25), 8, 3, 14);
        saveSession("session-next-mon", "30000-03", LocalDate.of(2026, 10, 26), 9, 1, 9);

        mockMvc.perform(get("/api/v1/admin/courses/30000-03/sessions")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(4))
                .andExpect(jsonPath("$[0].sessionId").value("session-mon"))
                .andExpect(jsonPath("$[1].sessionId").value("session-thu-1"))
                .andExpect(jsonPath("$[2].sessionId").value("session-thu-2"))
                .andExpect(jsonPath("$[3].sessionId").value("session-sun"));
    }

    @Test
    @DisplayName("4. from/to 쿼리 지정 시 경계 날짜를 포함해 명세 6.5 필드로 반환한다")
    void getCourseSessionsWithDateRangeIncludesBoundaries() throws Exception {
        saveSession("session-before", "30000-03", LocalDate.of(2026, 9, 30), 5, 1, 9);
        saveSession("session-start", "30000-03", LocalDate.of(2026, 10, 1), 5, 2, 9);
        saveSession("session-mid", "30000-03", LocalDate.of(2026, 10, 22), 8, 1, 10);
        saveSession("session-end", "30000-03", LocalDate.of(2026, 10, 31), 9, 1, 15);
        saveSession("session-after", "30000-03", LocalDate.of(2026, 11, 1), 10, 1, 9);

        mockMvc.perform(get("/api/v1/admin/courses/30000-03/sessions")
                        .param("from", "2026-10-01")
                        .param("to", "2026-10-31")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].sessionId").value("session-start"))
                .andExpect(jsonPath("$[0].date").value("2026-10-01"))
                .andExpect(jsonPath("$[0].week").value(5))
                .andExpect(jsonPath("$[0].sessionNumber").value(2))
                .andExpect(jsonPath("$[0].openAt").isNotEmpty())
                .andExpect(jsonPath("$[0].lateFrom").isNotEmpty())
                .andExpect(jsonPath("$[0].closeAt").isNotEmpty())
                .andExpect(jsonPath("$[1].sessionId").value("session-mid"))
                .andExpect(jsonPath("$[2].sessionId").value("session-end"));
    }

    @Test
    @DisplayName("5. from만 또는 to만 단독 지정 시 해당 경계일을 포함해 필터링한다")
    void getCourseSessionsWithSingleBound() throws Exception {
        saveSession("session-early", "30000-03", LocalDate.of(2026, 10, 15), 7, 1, 9);
        saveSession("session-exact", "30000-03", LocalDate.of(2026, 10, 22), 8, 1, 9);
        saveSession("session-late", "30000-03", LocalDate.of(2026, 10, 29), 9, 1, 9);

        mockMvc.perform(get("/api/v1/admin/courses/30000-03/sessions")
                        .param("from", "2026-10-22")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].sessionId").value("session-exact"))
                .andExpect(jsonPath("$[1].sessionId").value("session-late"));

        mockMvc.perform(get("/api/v1/admin/courses/30000-03/sessions")
                        .param("to", "2026-10-22")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].sessionId").value("session-early"))
                .andExpect(jsonPath("$[1].sessionId").value("session-exact"));
    }

    @Test
    @DisplayName("6. 수강등록은 있으나 조회 기간 내 차시가 없으면 200 OK와 빈 배열을 반환한다")
    void enrolledCourseWithNoSessionsInRangeReturnsEmptyList() throws Exception {
        Student student = saveStudent("2026920002", "이학생");
        courseEnrollmentRepository.save(new CourseEnrollment("30000-03", student));

        mockMvc.perform(get("/api/v1/admin/courses/30000-03/sessions")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    @DisplayName("7. 사전 등록되지 않은 강의 ID로 차시 조회 시 404 COURSE_NOT_FOUND를 반환한다")
    void unregisteredCourseReturns404() throws Exception {
        mockMvc.perform(get("/api/v1/admin/courses/99999-01/sessions")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("COURSE_NOT_FOUND"));
    }

    @Test
    @DisplayName("8. 조회 시작일(from)이 종료일(to)보다 늦으면 400 INVALID_REQUEST를 반환한다")
    void invalidDateRangeReturns400() throws Exception {
        saveSession("session-valid", "30000-03", LocalDate.of(2026, 10, 22), 8, 1, 9);

        mockMvc.perform(get("/api/v1/admin/courses/30000-03/sessions")
                        .param("from", "2026-10-31")
                        .param("to", "2026-10-01")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    @DisplayName("9. 날짜 형식이 올바르지 않으면 400 INVALID_REQUEST를 반환한다")
    void malformedDateQueryReturns400() throws Exception {
        mockMvc.perform(get("/api/v1/admin/courses/30000-03/sessions")
                        .param("from", "2026-99-99")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        mockMvc.perform(get("/api/v1/admin/courses/30000-03/sessions")
                        .param("from", "invalid")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    @DisplayName("10. 미인증 요청은 401 UNAUTHORIZED, 비관리자 권한은 403 ADMIN_REQUIRED를 반환한다")
    void authAndRoleEnforcement() throws Exception {
        mockMvc.perform(get("/api/v1/admin/courses"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        mockMvc.perform(get("/api/v1/admin/courses/30000-03/sessions"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        mockMvc.perform(get("/api/v1/admin/courses").with(user("kiosk").roles("DEVICE")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ADMIN_REQUIRED"));

        mockMvc.perform(get("/api/v1/admin/courses/30000-03/sessions").with(user("kiosk").roles("DEVICE")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ADMIN_REQUIRED"));
    }

    private Student saveStudent(String studentNumber, String name) {
        return studentRepository.save(Student.builder()
                .studentNumber(studentNumber)
                .name(name)
                .department("컴퓨터과학부")
                .admissionYear(2026)
                .faceVector(new byte[]{1, 2, 3, 4})
                .build());
    }

    private Session saveSession(String sessionId, String courseId, LocalDate date, int week, int sessionNumber, int startHour) {
        OffsetDateTime openAt = OffsetDateTime.of(date.getYear(), date.getMonthValue(), date.getDayOfMonth(), startHour, 0, 0, 0, KST);
        return sessionRepository.save(Session.builder()
                .sessionId(sessionId)
                .courseId(courseId)
                .date(date)
                .week(week)
                .sessionNumber(sessionNumber)
                .openAt(openAt)
                .lateFrom(openAt.plusMinutes(10))
                .closeAt(openAt.plusMinutes(50))
                .build());
    }

    private String loginAndGetAccessToken() throws Exception {
        AdminLoginRequest request = new AdminLoginRequest(ADMIN_LOGIN_ID, ADMIN_PASSWORD);
        MvcResult result = mockMvc.perform(post("/api/v1/admin/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode jsonNode = objectMapper.readTree(result.getResponse().getContentAsString());
        return jsonNode.get("accessToken").asString();
    }

    @TestConfiguration
    static class FixedClockConfig {
        @Bean
        @Primary
        Clock fixedAdminCourseClock() {
            return Clock.fixed(FIXED_INSTANT, SEOUL);
        }
    }
}
