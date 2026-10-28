package com.econz.crm.report.builder;

import com.econz.crm.activity.Activity;
import com.econz.crm.campaign.CampaignReportService;
import com.econz.crm.company.Company;
import com.econz.crm.contact.Contact;
import com.econz.crm.deal.Deal;
import com.econz.crm.property.CustomProperty;
import com.econz.crm.property.CustomPropertyRepository;
import com.econz.crm.property.DataType;
import com.econz.crm.team.Team;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * Single source of truth for what the Report Builder can show, filter, group and aggregate.
 * The frontend renders its pickers from this catalog (via the metadata endpoint) and the engine
 * validates every request against it, so adding a field here is all that is needed to expose it.
 */
@Component
@RequiredArgsConstructor
public class ReportFieldCatalog {

    public static final String CUSTOM_PREFIX = "cp:";

    private final CustomPropertyRepository customPropertyRepository;

    /** All fields of an object, built-in first, then active custom properties. Keyed and ordered. */
    public Map<String, FieldDef> fields(ReportObject object) {
        Map<String, FieldDef> map = new LinkedHashMap<>();
        for (FieldDef f : builtIn(object)) {
            map.put(f.key(), f);
        }
        for (FieldDef f : customFields(object)) {
            map.put(f.key(), f);
        }
        return map;
    }

    /** Default columns shown when the user has not picked any. */
    public List<String> defaultColumns(ReportObject object) {
        return switch (object) {
            case COMPANIES -> List.of("companyName", "industry", "lifecycleStage", "companyType", "city", "owner", "createdAt");
            case CONTACTS -> List.of("fullName", "email", "phone", "company", "lifecycleStage", "leadStatus", "owner", "createdAt");
            case DEALS -> List.of("dealName", "company", "dealStage", "amount", "topLine", "bottomLine", "dealOwner", "createdAt");
            case ACTIVITIES -> List.of("activityType", "subject", "status", "createdBy", "activityDate");
            case CAMPAIGNS -> List.of("name", "status", "owner", "audience", "sent", "openRate", "clickRate", "replyRate", "createdAt");
        };
    }

    /** The date field used for the report date range when the user does not choose one. */
    public String defaultDateField(ReportObject object) {
        return object == ReportObject.ACTIVITIES ? "activityDate" : "createdAt";
    }

    // ─── Built-in fields ───────────────────────────────────────────────────────

    private List<FieldDef> builtIn(ReportObject object) {
        return switch (object) {
            case COMPANIES -> companyFields();
            case CONTACTS -> contactFields();
            case DEALS -> dealFields();
            case ACTIVITIES -> activityFields();
            case CAMPAIGNS -> campaignFields();
        };
    }

    private List<FieldDef> companyFields() {
        List<FieldDef> f = new ArrayList<>();
        Class<Company> c = Company.class;
        f.add(text(c, "companyName", "Company Name", "Basic", true, Company::getCompanyName));
        f.add(text(c, "domain", "Domain", "Basic", true, Company::getDomain));
        f.add(text(c, "website", "Website", "Basic", false, Company::getWebsite));
        f.add(enm(c, "industry", "Industry", "Classification", Company::getIndustry));
        f.add(enm(c, "companyType", "Company Type", "Classification", Company::getCompanyType));
        f.add(enm(c, "lifecycleStage", "Lifecycle Stage", "Classification", Company::getLifecycleStage));
        f.add(num(c, "numberOfEmployees", "Employees", "Firmographics", FieldType.NUMBER,
                x -> x.getNumberOfEmployees() == null ? null : BigDecimal.valueOf(x.getNumberOfEmployees())));
        f.add(num(c, "annualRevenue", "Annual Revenue", "Firmographics", FieldType.CURRENCY, Company::getAnnualRevenue));
        f.add(text(c, "phone", "Phone", "Contact Info", false, Company::getPhone));
        f.add(text(c, "address", "Address", "Location", false, Company::getAddress));
        f.add(enm(c, "city", "City", "Location", Company::getCity));
        f.add(enm(c, "stateRegion", "State / Region", "Location", Company::getStateRegion));
        f.add(enm(c, "countryRegion", "Country / Region", "Location", Company::getCountryRegion));
        f.add(text(c, "postalCode", "Postal Code", "Location", true, Company::getPostalCode));
        f.add(text(c, "description", "Description", "Basic", false, Company::getDescription));
        f.add(user(c, "owner", "Owner", "Ownership", x -> name(x.getOwner())));
        f.add(user(c, "team", "Assigned Team", "Ownership", x -> teamName(x.getAssignedTeam())));
        f.add(user(c, "createdBy", "Created By", "Audit", x -> name(x.getCreatedBy())));
        f.add(temporal(c, "lastContacted", "Last Contacted", "Audit", FieldType.DATETIME, Company::getLastContacted));
        f.add(temporal(c, "createdAt", "Created Date", "Audit", FieldType.DATETIME, Company::getCreatedAt));
        f.add(temporal(c, "updatedAt", "Last Updated", "Audit", FieldType.DATETIME, Company::getUpdatedAt));
        return f;
    }

    private List<FieldDef> contactFields() {
        List<FieldDef> f = new ArrayList<>();
        Class<Contact> c = Contact.class;
        f.add(text(c, "firstName", "First Name", "Basic", true, Contact::getFirstName));
        f.add(text(c, "lastName", "Last Name", "Basic", true, Contact::getLastName));
        f.add(text(c, "fullName", "Full Name", "Basic", true, x -> join(x.getFirstName(), x.getLastName())));
        f.add(text(c, "email", "Email", "Contact Info", true, Contact::getEmail));
        f.add(text(c, "phone", "Phone", "Contact Info", false, Contact::getPhone));
        f.add(text(c, "mobilePhone", "Mobile Phone", "Contact Info", false, Contact::getMobilePhone));
        f.add(enm(c, "jobTitle", "Job Title", "Basic", Contact::getJobTitle));
        f.add(enm(c, "company", "Company", "Company", x -> x.getCompany() != null ? x.getCompany().getCompanyName() : null));
        f.add(enm(c, "companyIndustry", "Company Industry", "Company", x -> x.getCompany() != null ? x.getCompany().getIndustry() : null));
        f.add(enm(c, "lifecycleStage", "Lifecycle Stage", "Classification", Contact::getLifecycleStage));
        f.add(enm(c, "leadStatus", "Lead Status", "Classification", Contact::getLeadStatus));
        f.add(text(c, "address", "Address", "Location", false, Contact::getAddress));
        f.add(enm(c, "city", "City", "Location", Contact::getCity));
        f.add(enm(c, "stateRegion", "State / Region", "Location", Contact::getStateRegion));
        f.add(enm(c, "country", "Country", "Location", Contact::getCountry));
        f.add(text(c, "postalCode", "Postal Code", "Location", true, Contact::getPostalCode));
        f.add(enm(c, "timeZone", "Time Zone", "Location", Contact::getTimeZone));
        f.add(user(c, "owner", "Owner", "Ownership", x -> name(x.getOwner())));
        f.add(user(c, "team", "Assigned Team", "Ownership", x -> teamName(x.getAssignedTeam())));
        f.add(user(c, "createdBy", "Created By", "Audit", x -> name(x.getCreatedBy())));
        f.add(temporal(c, "createdAt", "Created Date", "Audit", FieldType.DATETIME, Contact::getCreatedAt));
        f.add(temporal(c, "updatedAt", "Last Updated", "Audit", FieldType.DATETIME, Contact::getUpdatedAt));
        return f;
    }

    private List<FieldDef> dealFields() {
        List<FieldDef> f = new ArrayList<>();
        Class<Deal> c = Deal.class;
        f.add(text(c, "dealName", "Deal Name", "Basic", true, Deal::getDealName));
        f.add(enm(c, "pipeline", "Pipeline", "Classification", Deal::getPipeline));
        f.add(enm(c, "dealStage", "Deal Stage", "Classification", Deal::getDealStage));
        f.add(enm(c, "dealStatus", "Deal Status (Open / Won / Lost)", "Classification", x -> dealStatus(x.getDealStage())));
        f.add(enm(c, "dealType", "Deal Type", "Classification", Deal::getDealType));
        f.add(num(c, "amount", "Amount", "Financial", FieldType.CURRENCY, Deal::getAmount));
        f.add(num(c, "topLine", "Top Line", "Financial", FieldType.CURRENCY, Deal::getTopLine));
        f.add(num(c, "bottomLine", "Bottom Line", "Financial", FieldType.CURRENCY, Deal::getBottomLine));
        f.add(enm(c, "currency", "Currency", "Financial", Deal::getCurrency));
        f.add(temporal(c, "closeDate", "Close Date", "Dates", FieldType.DATE, Deal::getCloseDate));
        f.add(enm(c, "company", "Company", "Company", x -> x.getCompany() != null ? x.getCompany().getCompanyName() : null));
        f.add(enm(c, "companyIndustry", "Company Industry", "Company", x -> x.getCompany() != null ? x.getCompany().getIndustry() : null));
        f.add(enm(c, "companyCity", "Company City", "Company", x -> x.getCompany() != null ? x.getCompany().getCity() : null));
        f.add(text(c, "description", "Description", "Basic", false, Deal::getDescription));
        f.add(user(c, "dealOwner", "Deal Owner", "Ownership", x -> name(x.getDealOwner())));
        f.add(user(c, "team", "Assigned Team", "Ownership", x -> teamName(x.getAssignedTeam())));
        f.add(user(c, "createdBy", "Created By", "Audit", x -> name(x.getCreatedBy())));
        f.add(temporal(c, "createdAt", "Created Date", "Audit", FieldType.DATETIME, Deal::getCreatedAt));
        f.add(temporal(c, "updatedAt", "Last Updated", "Audit", FieldType.DATETIME, Deal::getUpdatedAt));
        return f;
    }

    private List<FieldDef> activityFields() {
        List<FieldDef> f = new ArrayList<>();
        Class<Activity> c = Activity.class;
        f.add(enm(c, "activityType", "Activity Type", "Basic", x -> x.getActivityType() != null ? x.getActivityType().name() : null));
        f.add(text(c, "subject", "Subject", "Basic", true, Activity::getSubject));
        f.add(enm(c, "status", "Status", "Basic", Activity::getStatus));
        f.add(enm(c, "priority", "Priority", "Basic", Activity::getPriority));
        f.add(enm(c, "outcome", "Outcome", "Basic", Activity::getOutcome));
        f.add(enm(c, "direction", "Direction", "Basic", x -> x.getEmailDirection() != null ? x.getEmailDirection() : x.getDirection()));
        f.add(num(c, "durationMinutes", "Duration (minutes)", "Basic", FieldType.NUMBER,
                x -> x.getDurationSeconds() == null ? null
                        : BigDecimal.valueOf(x.getDurationSeconds()).divide(BigDecimal.valueOf(60), 1, RoundingMode.HALF_UP)));
        f.add(text(c, "emailFrom", "Email From", "Email", true, Activity::getEmailFrom));
        f.add(text(c, "emailTo", "Email To", "Email", false, Activity::getEmailTo));
        f.add(text(c, "body", "Body", "Basic", false, Activity::getBody));
        f.add(user(c, "createdBy", "Created By", "Audit", x -> name(x.getCreatedBy())));
        f.add(temporal(c, "activityDate", "Activity Date", "Dates", FieldType.DATETIME, Activity::getActivityDate));
        f.add(temporal(c, "createdAt", "Created Date", "Audit", FieldType.DATETIME, Activity::getCreatedAt));
        return f;
    }

    private List<FieldDef> campaignFields() {
        List<FieldDef> f = new ArrayList<>();
        Class<CampaignReportService.Row> c = CampaignReportService.Row.class;
        f.add(text(c, "name", "Campaign Name", "Basic", true, x -> x.campaign().getName()));
        f.add(enm(c, "status", "Status", "Basic", x -> x.campaign().getStatus().name()));
        f.add(text(c, "goal", "Goal", "Basic", false, x -> x.campaign().getGoal()));
        f.add(user(c, "owner", "Owner", "Ownership", x -> name(x.campaign().getOwner())));
        f.add(user(c, "createdBy", "Created By", "Audit", x -> name(x.campaign().getCreatedBy())));
        f.add(temporal(c, "startDate", "Start Date", "Dates", FieldType.DATE, x -> x.campaign().getStartDate()));
        f.add(temporal(c, "endDate", "End Date", "Dates", FieldType.DATE, x -> x.campaign().getEndDate()));
        f.add(temporal(c, "createdAt", "Created Date", "Audit", FieldType.DATETIME, x -> x.campaign().getCreatedAt()));
        f.add(count(c, "audience", "Audience (people)", CampaignReportService.Row::audience));
        f.add(count(c, "emails", "Emails", CampaignReportService.Row::emails));
        f.add(count(c, "sent", "Sent", CampaignReportService.Row::sent));
        f.add(count(c, "opened", "Opened (people)", CampaignReportService.Row::opened));
        f.add(count(c, "clicked", "Clicked (people)", CampaignReportService.Row::clicked));
        f.add(count(c, "replied", "Replied (people)", CampaignReportService.Row::replied));
        f.add(count(c, "unsubscribed", "Unsubscribed", CampaignReportService.Row::unsubscribed));
        f.add(rate(c, "openRate", "Open Rate (%)", x -> CampaignReportService.Row.percent(x.opened(), x.sent())));
        f.add(rate(c, "clickRate", "Click Rate (%)", x -> CampaignReportService.Row.percent(x.clicked(), x.sent())));
        f.add(rate(c, "replyRate", "Reply Rate (%)", x -> CampaignReportService.Row.percent(x.replied(), x.sent())));
        return f;
    }

    // ─── Custom property fields ────────────────────────────────────────────────

    private List<FieldDef> customFields(ReportObject object) {
        if (object.customPropertyType() == null) return List.of();
        List<FieldDef> out = new ArrayList<>();
        for (CustomProperty p : customPropertyRepository.findByEntityTypeAndIsActiveTrueOrderByCreatedAtAsc(object.customPropertyType())) {
            String key = CUSTOM_PREFIX + p.getInternalName();
            FieldType type = customType(p.getDataType());
            out.add(new FieldDef(key, p.getLabel(), "Custom Properties", type, true, r -> r.custom().get(key)));
        }
        return out;
    }

    public static FieldType customType(DataType dt) {
        return switch (dt) {
            case NUMBER -> FieldType.NUMBER;
            case BOOLEAN -> FieldType.BOOLEAN;
            case DATE -> FieldType.DATE;
            case DATETIME -> FieldType.DATETIME;
            case ENUM -> FieldType.ENUM;
            case TEXT, URL, PHONE -> FieldType.TEXT;
        };
    }

    // ─── Builders ──────────────────────────────────────────────────────────────

    private static <T> FieldDef text(Class<T> cls, String key, String label, String group, boolean groupable, Function<T, String> fn) {
        return new FieldDef(key, label, group, FieldType.TEXT, groupable, r -> blankToNull(fn.apply(r.entity(cls))));
    }

    private static <T> FieldDef enm(Class<T> cls, String key, String label, String group, Function<T, String> fn) {
        return new FieldDef(key, label, group, FieldType.ENUM, true, r -> blankToNull(fn.apply(r.entity(cls))));
    }

    private static <T> FieldDef user(Class<T> cls, String key, String label, String group, Function<T, String> fn) {
        return new FieldDef(key, label, group, FieldType.USER, true, r -> blankToNull(fn.apply(r.entity(cls))));
    }

    private static <T> FieldDef num(Class<T> cls, String key, String label, String group, FieldType type, Function<T, BigDecimal> fn) {
        return new FieldDef(key, label, group, type, false, r -> fn.apply(r.entity(cls)));
    }

    private static <T> FieldDef count(Class<T> cls, String key, String label, java.util.function.ToLongFunction<T> fn) {
        return num(cls, key, label, "Results", FieldType.NUMBER, x -> BigDecimal.valueOf(fn.applyAsLong(x)));
    }

    /** A percentage that is empty (not 0) while nothing has been sent. */
    private static <T> FieldDef rate(Class<T> cls, String key, String label, Function<T, Double> fn) {
        return num(cls, key, label, "Results", FieldType.NUMBER, x -> {
            Double v = fn.apply(x);
            return v == null ? null : BigDecimal.valueOf(v);
        });
    }

    private static <T, V> FieldDef temporal(Class<T> cls, String key, String label, String group, FieldType type, Function<T, V> fn) {
        return new FieldDef(key, label, group, type, true, r -> fn.apply(r.entity(cls)));
    }

    // ─── Helpers ───────────────────────────────────────────────────────────────

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s;
    }

    private static String name(User u) {
        return u == null ? null : u.getDisplayName();
    }

    private static String teamName(Team t) {
        return t == null ? null : t.getName();
    }

    private static String join(String a, String b) {
        String s = ((a == null ? "" : a) + " " + (b == null ? "" : b)).trim();
        return s.isEmpty() ? null : s;
    }

    private static String dealStatus(String stage) {
        if (stage == null) return "Open";
        String s = stage.trim().toLowerCase();
        if (s.equals("closed won")) return "Won";
        if (s.equals("closed lost")) return "Lost";
        return "Open";
    }
}
