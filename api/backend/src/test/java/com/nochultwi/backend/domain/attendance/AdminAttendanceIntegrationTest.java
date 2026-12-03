package com.nochultwi.backend.domain.attendance;

import com.nochultwi.backend.domain.admin.dto.AdminLoginRequest;
import com.nochultwi.backend.domain.admin.entity.Admin;
import com.nochultwi.backend.domain.admin.entity.AdminRole;
import com.nochultwi.backend.domain.admin.repository.AdminRepository;
import com.nochultwi.backend.domain.attendance.dto.AdminAttendancePatchRequest;
import com.nochultwi.backend.domain.attendance.entity.AttendanceAuditLog;
import com.nochultwi.backend.domain.attendance.entity.AttendanceRecord;
import com.nochultwi.backend.domain.attendance.entity.AttendanceSource;
import com.nochultwi.backend.domain.attendance.entity.AttendanceStatus;
import com.nochultwi.backend.domain.attendance.repository.AttendanceAuditLogRepository;
import com.nochultwi.backend.domain.attendance.repository.AttendanceRepository;
import com.nochultwi.backend.domain.course.entity.Session;
import com.nochultwi.backend.domain.course.repository.SessionRepository;
import com.nochultwi.backend.domain.device.entity.Device;
import com.nochultwi.backend.domain.device.repository.DeviceRepository;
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
import org.springframework.mock.web.MockMultipartFile;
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
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@ActiveProfiles({"local", "test"})
@Import(AdminAttendanceIntegrationTest.MutableClockConfig.class)
@Transactional
class AdminAttendanceIntegrationTest {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final ZoneOffset KST = ZoneOffset.of("+09:00");
    // 수업 시간창: 09:00 ~ 09:50 KST (lateFrom = 09:10 KST)
    private static final Instant IN_CLASS_09_15_KST = Instant.parse("2026-10-22T00:15:00Z");
    private static final Instant EXACT_CLOSE_09_50_KST = Instant.parse("2026-10-22T00:50:00Z");
    private static final Instant AFTER_CLOSE_10_00_KST = Instant.parse("2026-10-22T01:00:00Z");

    private static final String ADMIN_LOGIN_ID = "admin_att_it";
    private static final String ADMIN_PASSWORD = "AdminAttendancePassword2026!";
    private static final String COURSE_ID = "ATT-TEST-01";
    private static final String OTHER_COURSE_ID = "ATT-OTHER-02";
    private static final String SESSION_ID = "session-att-it-01";
    private static final String DEVICE_ID = "kiosk-att-test-01";
    private static final String DEVICE_KEY = "nctkey-att-test-01!";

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
    private SessionRepository sessionRepository;

    @Autowired
    private StudentRepository studentRepository;

    @Autowired
    private CourseEnrollmentRepository courseEnrollmentRepository;

    @Autowired
    private AttendanceRepository attendanceRepository;

    @Autowired
    private AttendanceAuditLogRepository attendanceAuditLogRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private MutableClock mutableClock;

    private MockMvc mockMvc;
    private Admin savedAdmin;
    private String adminToken;

    private Student studentA; // 학번 2026920001
    private Student studentB; // 학번 2026920002
    private Student studentC; // 학번 2026920003
    private Student unenrolledStudent;

    @BeforeEach
    void setUp() throws Exception {
        mutableClock.setInstant(IN_CLASS_09_15_KST);

        mockMvc = MockMvcBuilders.webAppContextSetup(context)
                .addFilters(requestIdFilter)
                .apply(springSecurity())
                .build();

        attendanceAuditLogRepository.deleteAll();
        attendanceRepository.deleteAll();
        courseEnrollmentRepository.deleteAll();
        studentRepository.deleteAll();
        sessionRepository.deleteAll();
        adminRepository.deleteAll();
        deviceRepository.deleteAll();

        savedAdmin = adminRepository.save(Admin.builder()
                .loginId(ADMIN_LOGIN_ID)
                .passwordHash(passwordEncoder.encode(ADMIN_PASSWORD))
                .name("김교수")
                .role(AdminRole.ROLE_ADMIN)
                .isActive(true)
                .build());

        deviceRepository.save(Device.builder()
                .deviceId(DEVICE_ID)
                .deviceKeyHash(passwordEncoder.encode(DEVICE_KEY))
                .name("출결테스트 단말기")
                .courseId(COURSE_ID)
                .isActive(true)
                .build());

        OffsetDateTime openAt = OffsetDateTime.of(2026, 10, 22, 9, 0, 0, 0, KST);
        sessionRepository.save(Session.builder()
                .sessionId(SESSION_ID)
                .courseId(COURSE_ID)
                .date(LocalDate.of(2026, 10, 22))
                .week(8)
                .sessionNumber(1)
                .openAt(openAt)
                .lateFrom(openAt.plusMinutes(10))
                .closeAt(openAt.plusMinutes(50))
                .build());

        // 이름 순서와 학번 순서가 다르도록 설정하여 학번 오름차순 정렬을 명확히 검증
        studentA = saveStudent("2026920001", "홍길동");
        studentB = saveStudent("2026920002", "강감찬");
        studentC = saveStudent("2026920003", "박지성");
        unenrolledStudent = saveStudent("2026929999", "타수업학생");

        courseEnrollmentRepository.save(new CourseEnrollment(COURSE_ID, studentC));
        courseEnrollmentRepository.save(new CourseEnrollment(COURSE_ID, studentA));
        courseEnrollmentRepository.save(new CourseEnrollment(COURSE_ID, studentB));
        courseEnrollmentRepository.save(new CourseEnrollment(OTHER_COURSE_ID, unenrolledStudent));

        adminToken = loginAndGetAccessToken();
    }

    @Test
    @DisplayName("1. 마감(closeAt) 전 조회 시 기록 없는 학생은 PENDING(AUTO), 얼굴 출석자는 FACE·updatedAt=null로 학번순 반환한다")
    void getAttendancesBeforeCloseAt() throws Exception {
        OffsetDateTime checkInTime = OffsetDateTime.of(2026, 10, 22, 9, 3, 15, 0, KST);
        OffsetDateTime lateTime = OffsetDateTime.of(2026, 10, 22, 9, 12, 0, 0, KST);

        attendanceRepository.save(AttendanceRecord.builder()
                .sessionId(SESSION_ID)
                .studentId(studentA.getId())
                .status(AttendanceStatus.PRESENT)
                .source(AttendanceSource.FACE)
                .checkedInAt(checkInTime)
                .isManualOverride(false)
                .build());

        attendanceRepository.save(AttendanceRecord.builder()
                .sessionId(SESSION_ID)
                .studentId(studentC.getId())
                .status(AttendanceStatus.LATE)
                .source(AttendanceSource.FACE)
                .checkedInAt(lateTime)
                .isManualOverride(false)
                .build());

        MvcResult result = mockMvc.perform(get("/api/v1/admin/sessions/" + SESSION_ID + "/attendances")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sessionId").value(SESSION_ID))
                .andExpect(jsonPath("$.serverTime").isNotEmpty())
                .andExpect(jsonPath("$.summary.total").value(3))
                .andExpect(jsonPath("$.summary.present").value(1))
                .andExpect(jsonPath("$.summary.late").value(1))
                .andExpect(jsonPath("$.summary.pending").value(1))
                .andExpect(jsonPath("$.summary.absent").value(0))
                .andExpect(jsonPath("$.totalElements").value(3))
                .andExpect(jsonPath("$.items[0].studentNumber").value("2026920001"))
                .andExpect(jsonPath("$.items[0].status").value("PRESENT"))
                .andExpect(jsonPath("$.items[0].source").value("FACE"))
                .andExpect(jsonPath("$.items[0].updatedAt").value(nullValue()))
                .andExpect(jsonPath("$.items[1].studentNumber").value("2026920002"))
                .andExpect(jsonPath("$.items[1].status").value("PENDING"))
                .andExpect(jsonPath("$.items[1].source").value("AUTO"))
                .andExpect(jsonPath("$.items[1].checkedInAt").value(nullValue()))
                .andExpect(jsonPath("$.items[1].updatedAt").value(nullValue()))
                .andExpect(jsonPath("$.items[2].studentNumber").value("2026920003"))
                .andExpect(jsonPath("$.items[2].status").value("LATE"))
                .andExpect(jsonPath("$.items[2].source").value("FACE"))
                .andExpect(jsonPath("$.items[2].updatedAt").value(nullValue()))
                .andReturn();

        JsonNode root = objectMapper.readTree(result.getResponse().getContentAsString());
        assertThat(OffsetDateTime.parse(root.get("items").get(0).get("checkedInAt").asString())).isEqualTo(checkInTime);
    }

    @Test
    @DisplayName("2. 정확히 마감 시각(now == closeAt) 및 마감 이후에는 기록 없는 학생이 자동으로 ABSENT(AUTO)로 조회된다")
    void getAttendancesAtAndAfterCloseAtMarksUnrecordedAbsent() throws Exception {
        attendanceRepository.save(AttendanceRecord.builder()
                .sessionId(SESSION_ID)
                .studentId(studentA.getId())
                .status(AttendanceStatus.PRESENT)
                .source(AttendanceSource.FACE)
                .checkedInAt(OffsetDateTime.of(2026, 10, 22, 9, 2, 0, 0, KST))
                .isManualOverride(false)
                .build());

        mutableClock.setInstant(EXACT_CLOSE_09_50_KST);
        mockMvc.perform(get("/api/v1/admin/sessions/" + SESSION_ID + "/attendances")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.summary.total").value(3))
                .andExpect(jsonPath("$.summary.present").value(1))
                .andExpect(jsonPath("$.summary.pending").value(0))
                .andExpect(jsonPath("$.summary.absent").value(2))
                .andExpect(jsonPath("$.items[1].status").value("ABSENT"))
                .andExpect(jsonPath("$.items[1].source").value("AUTO"))
                .andExpect(jsonPath("$.items[2].status").value("ABSENT"));

        mutableClock.setInstant(AFTER_CLOSE_10_00_KST);
        mockMvc.perform(get("/api/v1/admin/sessions/" + SESSION_ID + "/attendances")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.summary.absent").value(2))
                .andExpect(jsonPath("$.items[1].status").value("ABSENT"));
    }

    @Test
    @DisplayName("3. 이름/학번 query 및 status 필터 적용 시 items와 totalElements만 필터링되고 summary는 전체 수강생을 유지한다")
    void queryAndStatusFilterPreserveWholeSummary() throws Exception {
        attendanceRepository.save(AttendanceRecord.builder()
                .sessionId(SESSION_ID)
                .studentId(studentA.getId())
                .status(AttendanceStatus.PRESENT)
                .source(AttendanceSource.FACE)
                .checkedInAt(OffsetDateTime.of(2026, 10, 22, 9, 3, 0, 0, KST))
                .isManualOverride(false)
                .build());

        // 이름 부분 검색 ("감찬")
        mockMvc.perform(get("/api/v1/admin/sessions/" + SESSION_ID + "/attendances")
                        .param("query", "감찬")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.summary.total").value(3))
                .andExpect(jsonPath("$.summary.present").value(1))
                .andExpect(jsonPath("$.summary.pending").value(2))
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].name").value("강감찬"));

        // 학번 부분 검색 ("0003") + status=PENDING 동시 필터
        mockMvc.perform(get("/api/v1/admin/sessions/" + SESSION_ID + "/attendances")
                        .param("query", "0003")
                        .param("status", "PENDING")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.summary.total").value(3))
                .andExpect(jsonPath("$.summary.present").value(1))
                .andExpect(jsonPath("$.summary.pending").value(2))
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.items[0].studentNumber").value("2026920003"));
    }

    @Test
    @DisplayName("4. 페이지네이션(page, size)이 정확히 슬라이싱되며 범위 초과 페이지는 빈 목록과 전체 건수를 반환한다")
    void paginationSlicesFilteredResultsSafely() throws Exception {
        mockMvc.perform(get("/api/v1/admin/sessions/" + SESSION_ID + "/attendances")
                        .param("page", "1")
                        .param("size", "2")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.page").value(1))
                .andExpect(jsonPath("$.size").value(2))
                .andExpect(jsonPath("$.totalElements").value(3))
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].studentNumber").value("2026920003"));

        mockMvc.perform(get("/api/v1/admin/sessions/" + SESSION_ID + "/attendances")
                        .param("page", "5")
                        .param("size", "2")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(3))
                .andExpect(jsonPath("$.items.length()").value(0));
    }

    @Test
    @DisplayName("5. 잘못된 쿼리 파라미터(page=-1, size=0, size=101, 잘못된 status)는 400 INVALID_REQUEST를 반환한다")
    void invalidQueryParametersReturn400() throws Exception {
        mockMvc.perform(get("/api/v1/admin/sessions/" + SESSION_ID + "/attendances")
                        .param("page", "-1")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        mockMvc.perform(get("/api/v1/admin/sessions/" + SESSION_ID + "/attendances")
                        .param("size", "0")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        mockMvc.perform(get("/api/v1/admin/sessions/" + SESSION_ID + "/attendances")
                        .param("size", "101")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        mockMvc.perform(get("/api/v1/admin/sessions/" + SESSION_ID + "/attendances")
                        .param("status", "UNKNOWN")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    @DisplayName("6. 존재하지 않는 sessionId로 GET 또는 PATCH 호출 시 404 SESSION_NOT_FOUND를 반환한다")
    void unknownSessionReturns404() throws Exception {
        mockMvc.perform(get("/api/v1/admin/sessions/missing-session/attendances")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("SESSION_NOT_FOUND"));

        AdminAttendancePatchRequest request = new AdminAttendancePatchRequest(AttendanceStatus.PRESENT, "현장 확인");
        mockMvc.perform(patch("/api/v1/admin/sessions/missing-session/attendances/" + studentA.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("SESSION_NOT_FOUND"));
    }

    @Test
    @DisplayName("7. 미인증 학생(PENDING)을 관리자가 PRESENT로 정정하면 checkedInAt=null, source=ADMIN, updatedAt 및 감사 이력이 저장된다")
    void patchPendingStudentCreatesRecordAndAuditLog() throws Exception {
        AdminAttendancePatchRequest request = new AdminAttendancePatchRequest(AttendanceStatus.PRESENT, "현장 확인 후 정정");
        OffsetDateTime expectedCorrectedAt = OffsetDateTime.ofInstant(IN_CLASS_09_15_KST, SEOUL);

        MvcResult result = mockMvc.perform(patch("/api/v1/admin/sessions/" + SESSION_ID + "/attendances/" + studentB.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.studentId").value(studentB.getId()))
                .andExpect(jsonPath("$.name").value("강감찬"))
                .andExpect(jsonPath("$.studentNumber").value("2026920002"))
                .andExpect(jsonPath("$.status").value("PRESENT"))
                .andExpect(jsonPath("$.checkedInAt").value(nullValue()))
                .andExpect(jsonPath("$.source").value("ADMIN"))
                .andExpect(jsonPath("$.updatedAt").isNotEmpty())
                .andReturn();

        JsonNode root = objectMapper.readTree(result.getResponse().getContentAsString());
        assertThat(OffsetDateTime.parse(root.get("updatedAt").asString())).isEqualTo(expectedCorrectedAt);

        AttendanceRecord saved = attendanceRepository.findBySessionIdAndStudentId(SESSION_ID, studentB.getId()).orElseThrow();
        assertThat(saved.isManualOverride()).isTrue();
        assertThat(saved.getOverrideReason()).isEqualTo("현장 확인 후 정정");
        assertThat(saved.getCheckedInAt()).isNull();

        List<AttendanceAuditLog> logs =
                attendanceAuditLogRepository.findBySessionIdAndStudentIdOrderByCorrectedAtAsc(SESSION_ID, studentB.getId());
        assertThat(logs).hasSize(1);
        AttendanceAuditLog audit = logs.get(0);
        assertThat(audit.getAdminId()).isEqualTo(savedAdmin.getId());
        assertThat(audit.getPreviousStatus()).isEqualTo(AttendanceStatus.PENDING);
        assertThat(audit.getNewStatus()).isEqualTo(AttendanceStatus.PRESENT);
        assertThat(audit.getReason()).isEqualTo("현장 확인 후 정정");
        assertThat(audit.getCorrectedAt()).isEqualTo(expectedCorrectedAt);
    }

    @Test
    @DisplayName("8. 기존 얼굴 인증(FACE) 기록을 정정해도 기존 checkedInAt은 보존되고 source=ADMIN과 감사 이력이 남는다")
    void patchExistingFaceRecordPreservesCheckedInAt() throws Exception {
        OffsetDateTime originalFaceCheckedInAt = OffsetDateTime.of(2026, 10, 22, 9, 11, 30, 0, KST);
        attendanceRepository.save(AttendanceRecord.builder()
                .sessionId(SESSION_ID)
                .studentId(studentA.getId())
                .status(AttendanceStatus.LATE)
                .source(AttendanceSource.FACE)
                .checkedInAt(originalFaceCheckedInAt)
                .isManualOverride(false)
                .build());

        AdminAttendancePatchRequest request = new AdminAttendancePatchRequest(AttendanceStatus.PRESENT, "지각 이의 인정");
        MvcResult result = mockMvc.perform(patch("/api/v1/admin/sessions/" + SESSION_ID + "/attendances/" + studentA.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PRESENT"))
                .andExpect(jsonPath("$.source").value("ADMIN"))
                .andExpect(jsonPath("$.updatedAt").isNotEmpty())
                .andReturn();

        JsonNode root = objectMapper.readTree(result.getResponse().getContentAsString());
        assertThat(OffsetDateTime.parse(root.get("checkedInAt").asString())).isEqualTo(originalFaceCheckedInAt);

        List<AttendanceAuditLog> logs =
                attendanceAuditLogRepository.findBySessionIdAndStudentIdOrderByCorrectedAtAsc(SESSION_ID, studentA.getId());
        assertThat(logs).hasSize(1);
        assertThat(logs.get(0).getPreviousStatus()).isEqualTo(AttendanceStatus.LATE);
        assertThat(logs.get(0).getNewStatus()).isEqualTo(AttendanceStatus.PRESENT);
    }

    @Test
    @DisplayName("9. 동일 학생에 대한 다중 정정 시 단일 출석 레코드는 갱신되고 감사 이력은 불변으로 누적된다")
    void multiplePatchesAppendAuditLogs() throws Exception {
        AdminAttendancePatchRequest firstPatch = new AdminAttendancePatchRequest(AttendanceStatus.ABSENT, "대리 출석 의심");
        mockMvc.perform(patch("/api/v1/admin/sessions/" + SESSION_ID + "/attendances/" + studentA.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(firstPatch)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ABSENT"));

        mutableClock.setInstant(IN_CLASS_09_15_KST.plusSeconds(120));
        AdminAttendancePatchRequest secondPatch = new AdminAttendancePatchRequest(AttendanceStatus.PRESENT, "본인 소명 확인");
        mockMvc.perform(patch("/api/v1/admin/sessions/" + SESSION_ID + "/attendances/" + studentA.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(secondPatch)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PRESENT"));

        assertThat(attendanceRepository.findBySessionId(SESSION_ID)).hasSize(1);
        List<AttendanceAuditLog> logs =
                attendanceAuditLogRepository.findBySessionIdAndStudentIdOrderByCorrectedAtAsc(SESSION_ID, studentA.getId());
        assertThat(logs).hasSize(2);
        assertThat(logs.get(0).getPreviousStatus()).isEqualTo(AttendanceStatus.PENDING);
        assertThat(logs.get(0).getNewStatus()).isEqualTo(AttendanceStatus.ABSENT);
        assertThat(logs.get(1).getPreviousStatus()).isEqualTo(AttendanceStatus.ABSENT);
        assertThat(logs.get(1).getNewStatus()).isEqualTo(AttendanceStatus.PRESENT);
    }

    @Test
    @DisplayName("10. 마감 이후 미인증 학생 정정 시 이전 상태는 ABSENT로 기록되며 관리자 정정이 자동 결석보다 우선한다")
    void patchAfterCloseAtLogsPreviousAbsentAndOverridesAutoAbsent() throws Exception {
        mutableClock.setInstant(AFTER_CLOSE_10_00_KST);

        AdminAttendancePatchRequest request = new AdminAttendancePatchRequest(AttendanceStatus.PRESENT, "사후 공결 승인");
        mockMvc.perform(patch("/api/v1/admin/sessions/" + SESSION_ID + "/attendances/" + studentB.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PRESENT"))
                .andExpect(jsonPath("$.source").value("ADMIN"));

        List<AttendanceAuditLog> logs =
                attendanceAuditLogRepository.findBySessionIdAndStudentIdOrderByCorrectedAtAsc(SESSION_ID, studentB.getId());
        assertThat(logs).hasSize(1);
        assertThat(logs.get(0).getPreviousStatus()).isEqualTo(AttendanceStatus.ABSENT);
        assertThat(logs.get(0).getNewStatus()).isEqualTo(AttendanceStatus.PRESENT);

        mockMvc.perform(get("/api/v1/admin/sessions/" + SESSION_ID + "/attendances")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.summary.present").value(1))
                .andExpect(jsonPath("$.summary.absent").value(2))
                .andExpect(jsonPath("$.items[1].status").value("PRESENT"))
                .andExpect(jsonPath("$.items[1].source").value("ADMIN"));
    }

    @Test
    @DisplayName("11. PATCH 입력 검증 실패(status=PENDING, 빈 reason, null status) 시 400 INVALID_REQUEST를 반환한다")
    void patchValidationFailuresReturn400() throws Exception {
        AdminAttendancePatchRequest pendingReq = new AdminAttendancePatchRequest(AttendanceStatus.PENDING, "미인증 되돌리기 시도");
        mockMvc.perform(patch("/api/v1/admin/sessions/" + SESSION_ID + "/attendances/" + studentA.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(pendingReq)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        mockMvc.perform(patch("/api/v1/admin/sessions/" + SESSION_ID + "/attendances/" + studentA.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"PRESENT\",\"reason\":\"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        mockMvc.perform(patch("/api/v1/admin/sessions/" + SESSION_ID + "/attendances/" + studentA.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"상태 누락\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    @DisplayName("12. 해당 차시 강좌의 수강생이 아니거나 존재하지 않는 studentId로 PATCH 시 404 STUDENT_NOT_FOUND를 반환한다")
    void patchUnenrolledOrMissingStudentReturns404() throws Exception {
        AdminAttendancePatchRequest request = new AdminAttendancePatchRequest(AttendanceStatus.PRESENT, "정정 시도");

        mockMvc.perform(patch("/api/v1/admin/sessions/" + SESSION_ID + "/attendances/" + unenrolledStudent.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("STUDENT_NOT_FOUND"));

        mockMvc.perform(patch("/api/v1/admin/sessions/" + SESSION_ID + "/attendances/999999")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("STUDENT_NOT_FOUND"));
    }

    @Test
    @DisplayName("13. 관리자 ABSENT 정정 후 키오스크 재인식 시 ATTENDANCE_LOCKED가 반환되며, 미인증(401)·비관리자(403)는 차단된다")
    void adminAbsentOverrideLocksKioskRecognitionAndSecurityIsEnforced() throws Exception {
        // 수강생이 studentB(강감찬) 1명만 있을 때도 동작하도록, 강감찬(이름 오름차순 1순위)을 ABSENT 정정
        AdminAttendancePatchRequest absentPatch = new AdminAttendancePatchRequest(AttendanceStatus.ABSENT, "부정 출석 결석 처리");
        mockMvc.perform(patch("/api/v1/admin/sessions/" + SESSION_ID + "/attendances/" + studentB.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(absentPatch)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ABSENT"));

        MockMultipartFile image = new MockMultipartFile("image", "face.jpg", "image/jpeg", new byte[]{1, 2, 3, 4});
        mockMvc.perform(multipart("/api/v1/kiosk/recognitions")
                        .file(image)
                        .param("courseId", COURSE_ID)
                        .param("sessionId", SESSION_ID)
                        .param("capturedAt", "2026-10-22T09:15:00+09:00")
                        .header("X-Device-Id", DEVICE_ID)
                        .header("X-Device-Key", DEVICE_KEY))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.result").value("ATTENDANCE_LOCKED"));

        mockMvc.perform(get("/api/v1/admin/sessions/" + SESSION_ID + "/attendances"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        mockMvc.perform(patch("/api/v1/admin/sessions/" + SESSION_ID + "/attendances/" + studentA.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(absentPatch)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        mockMvc.perform(get("/api/v1/admin/sessions/" + SESSION_ID + "/attendances")
                        .with(user("kiosk").roles("DEVICE")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ADMIN_REQUIRED"));

        mockMvc.perform(patch("/api/v1/admin/sessions/" + SESSION_ID + "/attendances/" + studentA.getId())
                        .with(user("kiosk").roles("DEVICE"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(absentPatch)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ADMIN_REQUIRED"));
    }

    private Student saveStudent(String studentNumber, String name) {
        return studentRepository.save(Student.builder()
                .studentNumber(studentNumber)
                .name(name)
                .department("컴퓨터과학부")
                .admissionYear(2026)
                .faceVector(new byte[]{1, 0, 0, 0})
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
    static class MutableClockConfig {
        @Bean
        @Primary
        MutableClock adminAttendanceClock() {
            return new MutableClock(IN_CLASS_09_15_KST, SEOUL);
        }
    }

    static class MutableClock extends Clock {
        private Instant instant;
        private final ZoneId zone;

        MutableClock(Instant initialInstant, ZoneId zone) {
            this.instant = initialInstant;
            this.zone = zone;
        }

        void setInstant(Instant instant) {
            this.instant = instant;
        }

        @Override
        public ZoneId getZone() {
            return zone;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return new MutableClock(this.instant, zone);
        }

        @Override
        public Instant instant() {
            return instant;
        }
    }
}
