"""
Schema Mapper — Maps all 27 Google Sheets tabs to their canonical Supabase PostgreSQL tables
with explicit field normalization for observed header drift.
"""
from typing import Any, Dict, Optional
from data_cleaner import clean_bool, clean_float, clean_int, clean_str, parse_timestamp


WORKSHEET_TO_TABLE: Dict[str, str] = {
    "ContactForm": "leads",
    "Inbound_Leads": "leads",
    "Google_Ad_Leads": "leads",
    "youtube_lead": "leads",
    "linkedin_lead": "leads",
    "Consultation_Requests": "consultation_requests",
    "Strategy_Session_Bookings": "strategy_sessions",
    "Course_Enquiries": "course_enquiries",
    "Career_Applications": "career_applications",
    "Partner_Applications": "partner_applications",
    "Chatbot_Leads": "chatbot_leads",
    "Registered_Users": "registrations",
    "User_Logins": "user_logins",
    "User_Sessions": "user_sessions",
    "User Sessions": "user_sessions",
    "App Tokens": "app_tokens",
    "Estimator_Calculations": "estimator_calculations",
    "Exit_Intent_Feedback": "exit_intent_feedback",
    "Traffic_Analytics": "traffic_analytics",
    "Behavior_Metrics": "behavioral_metrics",
    "User_Behavior": "behavioral_metrics",
    "Engagement_Metrics": "behavioral_metrics",
    "Daily_Reports": "daily_reports",
    "Weekly_Reports": "weekly_reports",
    "Monthly_Reports": "monthly_reports",
    "Database_Summary": "database_summary",
    "Analytics_Email_Log": "automation_logs",
}


def pick(row: Dict[str, Any], *keys: str) -> Optional[str]:
    for k in keys:
        v = clean_str(row.get(k))
        if v is not None:
            return v
    return None


def map_row(worksheet_name: str, row: Dict[str, Any], spreadsheet_id: str, batch_id: str) -> Optional[Dict[str, Any]]:
    table = WORKSHEET_TO_TABLE.get(worksheet_name)
    if not table:
        return None

    raw_clean = {k: v for k, v in row.items() if not k.startswith("__")}
    ts = parse_timestamp(pick(row, "Timestamp", "timestamp", "submitted_at", "Created At", "Generated Date", "Delivery Timestamp"))

    base_provenance = {
        "source_system": "google_sheets",
        "source_spreadsheet": spreadsheet_id,
        "source_worksheet": worksheet_name,
        "source_row_number": row.get("__row_number"),
        "source_record_id": row.get("__source_record_id"),
        "migration_batch_id": batch_id,
        "raw_payload": raw_clean,
    }

    if table == "leads":
        default_source = {
            "ContactForm": "Contact Form",
            "Google_Ad_Leads": "Google Ads",
            "youtube_lead": "YouTube",
            "linkedin_lead": "LinkedIn",
        }.get(worksheet_name, "Inbound Lead")
        return {
            **base_provenance,
            "source_timestamp": ts,
            "lead_number": pick(row, "Lead Number", "lead_number"),
            "full_name": pick(row, "Full Name", "Name", "name") or "Unknown",
            "email": pick(row, "Email", "email") or "",
            "phone": pick(row, "Phone", "phone"),
            "company": pick(row, "Company", "company"),
            "designation": pick(row, "Designation", "Job Title"),
            "industry": pick(row, "Industry", "industry"),
            "company_size": pick(row, "Company Size"),
            "requirement": pick(row, "Requirement", "requirement", "Service", "serviceInterest", "Ad Scope", "Message", "message"),
            "advisory_scope": pick(row, "Advisory Scope"),
            "preferred_date": pick(row, "Preferred Date", "slotTime"),
            "lead_source": pick(row, "Lead Source", "Lead_Source", "lead_source", "source") or default_source,
            "source_page": pick(row, "Source Page", "source_page", "page_url", "Page"),
            "utm_source": pick(row, "UTM Source", "utm_source"),
            "utm_medium": pick(row, "UTM Medium", "utm_medium"),
            "utm_campaign": pick(row, "UTM Campaign", "utm_campaign"),
            "utm_term": pick(row, "UTM Term", "utm_term"),
            "utm_content": pick(row, "UTM Content", "utm_content"),
            "referrer": pick(row, "referrer"),
            "jira_issue_key": pick(row, "Jira Issue Key", "jira_issue_key"),
            "jira_status": pick(row, "Jira Status", "jira_status"),
            "jira_url": pick(row, "Jira URL", "jira_url"),
            "status": pick(row, "Status", "status", "Lead Status") or "New",
            "ip_location": pick(row, "IP Location", "ipLocation", "location"),
            "ip_address": pick(row, "IP Address", "ipAddress"),
        }

    if table == "consultation_requests":
        return {
            **base_provenance,
            "source_timestamp": ts,
            "lead_number": pick(row, "Lead Number"),
            "full_name": pick(row, "Full Name", "Name") or "Unknown",
            "email": pick(row, "Email") or "",
            "phone": pick(row, "Phone"),
            "company": pick(row, "Company", "Organization"),
            "industry": pick(row, "Industry"),
            "company_size": pick(row, "Company Size"),
            "offerings": pick(row, "Offerings", "Service Interest", "Type"),
            "functional_areas": pick(row, "Functional Areas"),
            "audit_scope": pick(row, "Audit Scope", "Scope", "Requirement"),
            "timeline": pick(row, "Timeline", "SlotTime", "Audit_Date"),
            "message": pick(row, "Message"),
            "lead_source": pick(row, "Lead Source") or "Schedule GRC Audit Form",
            "source_page": pick(row, "source_page"),
            "status": pick(row, "Lead Status", "Status") or "New",
            "ip_location": pick(row, "ipLocation", "location"),
            "ip_address": pick(row, "ipAddress"),
        }

    if table == "strategy_sessions":
        return {
            **base_provenance,
            "source_timestamp": ts,
            "lead_number": pick(row, "Lead Number"),
            "booking_reference": pick(row, "Booking Reference"),
            "full_name": pick(row, "Full Name") or "Unknown",
            "business_email": pick(row, "Business Email", "Email") or "",
            "company": pick(row, "Company"),
            "job_title": pick(row, "Job Title"),
            "phone": pick(row, "Phone"),
            "industry": pick(row, "Industry"),
            "area_of_interest": pick(row, "Area of Interest", "Service Interest"),
            "business_objective": pick(row, "Business Objective", "Message"),
            "preferred_date": pick(row, "Preferred Date"),
            "time_slot": pick(row, "Time Slot"),
            "time_zone": pick(row, "Time Zone") or "IST (UTC+5:30)",
            "duration_minutes": clean_int(row.get("Duration (min)"), 30),
            "meeting_format": pick(row, "Meeting Format"),
            "video_call_link": pick(row, "Video Call Link"),
            "booking_status": pick(row, "Booking Status", "Status", "Lead Status") or "Confirmed",
            "lead_source": pick(row, "Lead Source", "Source") or "Book a Strategy Session",
            "source_page": pick(row, "Source Page"),
            "utm_source": pick(row, "UTM Source"),
            "utm_medium": pick(row, "UTM Medium"),
            "utm_campaign": pick(row, "UTM Campaign"),
            "ip_location": pick(row, "IP Location", "location"),
            "ip_address": pick(row, "IP Address"),
        }

    if table == "course_enquiries":
        return {
            **base_provenance,
            "source_timestamp": ts,
            "lead_number": pick(row, "Lead Number"),
            "full_name": pick(row, "Full Name", "Name") or "Unknown",
            "email": pick(row, "Email") or "",
            "phone": pick(row, "Phone"),
            "organization": pick(row, "Organization"),
            "role": pick(row, "Role"),
            "course_name": pick(row, "Program / Course", "courseName"),
            "experience_level": pick(row, "Experience Level", "experience"),
            "learning_goal": pick(row, "Learning Goal"),
            "message": pick(row, "Message"),
            "status": pick(row, "Status") or "New",
        }

    if table == "career_applications":
        return {
            **base_provenance,
            "source_timestamp": ts,
            "role": pick(row, "Role") or "Applicant",
            "full_name": pick(row, "Name", "Full Name") or "Unknown",
            "email": pick(row, "Email") or "",
            "phone": pick(row, "Phone"),
            "experience": pick(row, "Experience"),
            "portfolio_url": pick(row, "Portfolio_URL"),
            "resume_filename": pick(row, "Resume_Filename"),
            "resume_file_link": pick(row, "Resume_File_Link"),
            "drive_file_id": pick(row, "Drive_File_ID"),
            "cover_note": pick(row, "Cover_Note"),
            "status": pick(row, "Status") or "Received",
        }

    if table == "partner_applications":
        return {
            **base_provenance,
            "source_timestamp": ts,
            "lead_number": pick(row, "Lead Number"),
            "full_name": pick(row, "Full Name", "Name") or "Unknown",
            "email": pick(row, "Email") or "",
            "company": pick(row, "Company"),
            "partnership_type": pick(row, "Partnership Type", "PartnerType"),
            "phone": pick(row, "Phone"),
            "country_or_location": pick(row, "Country", "Location"),
            "coverage_scope": pick(row, "Coverage Scope"),
            "message": pick(row, "Message"),
            "status": pick(row, "Status") or "New",
        }

    if table == "chatbot_leads":
        return {
            **base_provenance,
            "source_timestamp": ts,
            "lead_number": pick(row, "Lead Number"),
            "full_name": pick(row, "Name", "Full Name") or "Unknown",
            "email": pick(row, "Email"),
            "phone": pick(row, "Phone"),
            "topic": pick(row, "Topic"),
            "discussion_summary": pick(row, "Discussion_Summary", "message"),
            "lead_source": pick(row, "Lead Source") or "GRC Chatbot",
            "utm_source": pick(row, "UTM Source"),
            "utm_campaign": pick(row, "UTM Campaign"),
            "ip_location": pick(row, "IP Location", "location"),
            "ip_address": pick(row, "ipAddress"),
            "status": pick(row, "Status") or "New",
        }

    if table == "registrations":
        return {
            **base_provenance,
            "source_timestamp": ts,
            "user_id": pick(row, "User ID"),
            "lead_number": pick(row, "Lead Number"),
            "full_name": pick(row, "Full Name", "Name") or "Unknown",
            "business_email": pick(row, "Business Email", "Email") or "",
            "mobile_number": pick(row, "Mobile Number", "Mobile"),
            "company_name": pick(row, "Company Name", "Company", "Organization"),
            "official_website": pick(row, "Official Website"),
            "country": pick(row, "Country"),
            "state_region": pick(row, "State / Region"),
            "city": pick(row, "City"),
            "industry_sector": pick(row, "Industry Sector", "Industry"),
            "sub_industry": pick(row, "Sub-Industry"),
            "company_size": pick(row, "Company Size"),
            "registration_type": pick(row, "Registration Type", "Role"),
            "business_operations": pick(row, "Business Operations"),
            "terms_accepted": clean_bool(row.get("Terms Accepted"), True),
            "registration_status": pick(row, "Registration Status", "Account_Status") or "Active",
            "ip_address": pick(row, "IP Address"),
            "user_agent": pick(row, "User Agent"),
        }

    if table == "user_logins":
        return {
            **base_provenance,
            "source_timestamp": ts,
            "user_id": pick(row, "User ID", "Identifier"),
            "email": pick(row, "Email"),
            "full_name": pick(row, "Full Name"),
            "company": pick(row, "Company"),
            "auth_provider": pick(row, "Auth Provider"),
            "login_status": pick(row, "Login_Status"),
            "action": pick(row, "Action"),
            "page_path": pick(row, "Page_Path"),
            "session_id": pick(row, "Session ID"),
            "token_type": pick(row, "Token Type"),
            "ip_location": pick(row, "IP Location"),
            "ip_address": pick(row, "IP Address"),
            "user_agent": pick(row, "User Agent"),
        }

    if table == "user_sessions":
        return {
            **base_provenance,
            "source_timestamp": parse_timestamp(pick(row, "Created At", "Timestamp", "Sync Timestamp")) or ts,
            "session_id": pick(row, "Session ID") or row["__source_record_id"],
            "user_id": pick(row, "User ID"),
            "email": pick(row, "Email"),
            "full_name": pick(row, "Full Name"),
            "company": pick(row, "Company"),
            "auth_provider": pick(row, "Auth Provider"),
            "token_type": pick(row, "Token Type"),
            "masked_token": pick(row, "Masked Token"),
            "status": pick(row, "Status") or "Active",
            "ip_address": pick(row, "IP Address"),
            "user_agent": pick(row, "User Agent"),
            "last_active": parse_timestamp(pick(row, "Last Active")),
            "expires_at": parse_timestamp(pick(row, "Expires At")),
            "revoked_at": parse_timestamp(pick(row, "Revoked At")),
            "revoked_reason": pick(row, "Revoked Reason"),
        }

    if table == "app_tokens":
        return {
            **base_provenance,
            "source_timestamp": parse_timestamp(pick(row, "Created At", "Timestamp", "Sync Timestamp")) or ts,
            "token_id": pick(row, "Token ID") or row["__source_record_id"],
            "application_name": pick(row, "Application Name"),
            "client_owner": pick(row, "Client / Owner"),
            "environment": pick(row, "Environment"),
            "scopes": pick(row, "Scopes"),
            "duration_days": clean_int(row.get("Duration (Days)")),
            "days_remaining": clean_int(row.get("Days Remaining")),
            "expiry_status": pick(row, "Expiry Status"),
            "masked_key": pick(row, "Masked Key"),
            "expires_at": parse_timestamp(pick(row, "Expires At")),
            "last_used": parse_timestamp(pick(row, "Last Used")),
            "revoked_at": parse_timestamp(pick(row, "Revoked At")),
            "revoked_reason": pick(row, "Revoked Reason"),
            "ip_host": pick(row, "IP / Host"),
        }

    if table == "estimator_calculations":
        return {
            **base_provenance,
            "source_timestamp": ts,
            "employee_range": pick(row, "Employee_Range", "Employee Count"),
            "state_coverage": pick(row, "State_Coverage", "Cloud Scope"),
            "selected_modules": pick(row, "Selected_Modules", "Frameworks Selected"),
            "ai_slabs": pick(row, "AI_Slabs"),
            "est_monthly_liability": pick(row, "Est_Monthly_Liability", "Estimated Cost (INR)"),
            "user_email": pick(row, "User Email"),
            "phone": pick(row, "Phone"),
            "ip_location": pick(row, "IP Location"),
        }

    if table == "exit_intent_feedback":
        return {
            **base_provenance,
            "source_timestamp": ts,
            "feedback_type": pick(row, "Feedback_Type", "Feedback"),
            "offer_requested": pick(row, "Offer_Requested"),
            "comments": pick(row, "Comments"),
            "page_url": pick(row, "Page URL"),
            "time_on_page": clean_int(row.get("Time On Page (s)")),
            "ip_location": pick(row, "IP Location"),
            "ip_address": pick(row, "IP Address"),
        }

    if table == "traffic_analytics":
        return {
            **base_provenance,
            "source_timestamp": ts,
            "session_id": pick(row, "sessionId", "Session ID"),
            "visitor_id": pick(row, "visitorId", "Visitor ID"),
            "page_path": pick(row, "pagePath", "Page Path"),
            "page_title": pick(row, "pageTitle", "Page Title"),
            "referrer": pick(row, "referrer", "Referrer"),
            "traffic_source": pick(row, "trafficSource", "Traffic Source"),
            "utm_source": pick(row, "UTM Source", "utm_source"),
            "utm_medium": pick(row, "UTM Medium", "utm_medium"),
            "utm_campaign": pick(row, "UTM Campaign", "utm_campaign"),
            "utm_term": pick(row, "UTM Term", "utm_term"),
            "utm_content": pick(row, "UTM Content", "utm_content"),
            "organization": pick(row, "Organization"),
            "ip_location": pick(row, "ipLocation", "IP Location", "location"),
            "ip_address": pick(row, "ipAddress", "IP Address"),
            "variant": pick(row, "Variant") or "Default",
        }

    if table == "behavioral_metrics":
        return {
            **base_provenance,
            "source_timestamp": ts,
            "session_id": pick(row, "Session ID", "session_id"),
            "visitor_id": pick(row, "Visitor ID", "user_id"),
            "page_url": pick(row, "Page URL", "page_url"),
            "page_path": pick(row, "Page Path", "page", "Page"),
            "category": pick(row, "Category", "event_category"),
            "action": pick(row, "Action", "event_action", "event_name"),
            "metric_name": pick(row, "Metric Name"),
            "metric_value": pick(row, "Value"),
            "element_info": pick(row, "Element Info", "element_text", "element_id"),
            "scroll_depth": clean_float(row.get("Scroll Depth (%)") or row.get("scroll_percentage") or row.get("max_scroll_depth")),
            "time_on_page": clean_float(row.get("Dwell Time (s)") or row.get("time_on_page")),
            "ip_location": pick(row, "IP Location", "location"),
            "ip_address": pick(row, "IP Address", "ip_address"),
            "variant": pick(row, "Variant"),
        }

    if table == "daily_reports":
        return {
            **base_provenance,
            "report_date": pick(row, "Date") or "",
            "strategy_sessions": clean_int(row.get("Strategy Sessions"), 0),
            "inbound_leads": clean_int(row.get("Inbound Leads"), 0),
            "course_enquiries": clean_int(row.get("Course Enquiries"), 0),
            "audit_consultations": clean_int(row.get("Audit Consultations"), 0),
            "partner_apps": clean_int(row.get("Partner Apps"), 0),
            "career_apps": clean_int(row.get("Career Apps"), 0),
            "estimators": clean_int(row.get("Estimators"), 0),
            "registrations": clean_int(row.get("Registrations"), 0),
            "total_actions": clean_int(row.get("Total Actions"), 0),
        }

    if table == "weekly_reports":
        return {
            **base_provenance,
            "week_period": pick(row, "Week Period") or "",
            "strategy_sessions": clean_int(row.get("Strategy Sessions"), 0),
            "inbound_leads": clean_int(row.get("Inbound Leads"), 0),
            "course_enquiries": clean_int(row.get("Course Enquiries"), 0),
            "audit_consultations": clean_int(row.get("Audit Consultations"), 0),
            "partner_apps": clean_int(row.get("Partner Apps"), 0),
            "career_apps": clean_int(row.get("Career Apps"), 0),
            "estimators": clean_int(row.get("Estimators"), 0),
            "registrations": clean_int(row.get("Registrations"), 0),
            "total_form_submissions": clean_int(row.get("Total Form Submissions"), 0),
        }

    if table == "monthly_reports":
        return {
            **base_provenance,
            "month_label": pick(row, "Month") or "",
            "strategy_sessions": clean_int(row.get("Strategy Sessions"), 0),
            "inbound_leads": clean_int(row.get("Inbound Leads"), 0),
            "course_enquiries": clean_int(row.get("Course Enquiries"), 0),
            "audit_consultations": clean_int(row.get("Audit Consultations"), 0),
            "partner_apps": clean_int(row.get("Partner Apps"), 0),
            "career_apps": clean_int(row.get("Career Apps"), 0),
            "estimators": clean_int(row.get("Estimators"), 0),
            "registrations": clean_int(row.get("Registrations"), 0),
            "total_form_submissions": clean_int(row.get("Total Form Submissions"), 0),
        }

    if table == "database_summary":
        return {
            **base_provenance,
            "table_name": pick(row, "Table Name") or "",
            "total_records": clean_int(row.get("Total Records"), 0),
            "status": pick(row, "Status"),
            "table_type": pick(row, "Table Type"),
            "last_updated": pick(row, "Last Updated"),
        }

    if table == "automation_logs":
        return {
            **base_provenance,
            "report_id": pick(row, "Report ID"),
            "report_type": pick(row, "Report Type"),
            "reporting_period": pick(row, "Reporting Period"),
            "generated_date": pick(row, "Generated Date"),
            "recipient": pick(row, "Recipient"),
            "email_subject": pick(row, "Email Subject"),
            "delivery_status": pick(row, "Delivery Status"),
            "delivery_timestamp": parse_timestamp(pick(row, "Delivery Timestamp")),
            "error_message": pick(row, "Error Message"),
        }

    return None

