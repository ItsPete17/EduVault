--
-- PostgreSQL database dump
--


-- Dumped from database version 18.4
-- Dumped by pg_dump version 18.4

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: resource_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.resource_status AS ENUM (
    'pending',
    'approved',
    'rejected',
    'archived'
);


--
-- Name: review_decision; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.review_decision AS ENUM (
    'approved',
    'rejected'
);


--
-- Name: user_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.user_role AS ENUM (
    'student',
    'lecturer',
    'admin'
);


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: academic_terms; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.academic_terms (
    id integer NOT NULL,
    name character varying(120) NOT NULL,
    code character varying(30) NOT NULL,
    start_date date NOT NULL,
    end_date date NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_academic_terms_term_dates CHECK ((start_date < end_date))
);


--
-- Name: academic_terms_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.academic_terms_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: academic_terms_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.academic_terms_id_seq OWNED BY public.academic_terms.id;


--
-- Name: account_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_tokens (
    token_hash character varying(64) NOT NULL,
    user_id integer NOT NULL,
    purpose character varying(30) NOT NULL,
    email character varying(320) NOT NULL,
    created_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    consumed_at timestamp with time zone,
    CONSTRAINT ck_account_tokens_account_token_purpose CHECK (((purpose)::text = ANY ((ARRAY['verify_email'::character varying, 'reset_password'::character varying])::text[])))
);


--
-- Name: alembic_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.alembic_version (
    version_num character varying(32) NOT NULL
);


--
-- Name: assistant_exchanges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.assistant_exchanges (
    id integer NOT NULL,
    user_id integer NOT NULL,
    question character varying(2000) NOT NULL,
    response jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: assistant_exchanges_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.assistant_exchanges_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: assistant_exchanges_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.assistant_exchanges_id_seq OWNED BY public.assistant_exchanges.id;


--
-- Name: categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categories (
    id integer NOT NULL,
    name character varying(100) NOT NULL,
    slug character varying(120) NOT NULL,
    description text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: categories_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.categories_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: categories_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.categories_id_seq OWNED BY public.categories.id;


--
-- Name: course_announcements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.course_announcements (
    id integer NOT NULL,
    course_id integer NOT NULL,
    author_id integer NOT NULL,
    title character varying(180) NOT NULL,
    body text NOT NULL,
    is_pinned boolean DEFAULT false NOT NULL,
    is_archived boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: course_announcements_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.course_announcements_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: course_announcements_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.course_announcements_id_seq OWNED BY public.course_announcements.id;


--
-- Name: course_enrollments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.course_enrollments (
    id integer NOT NULL,
    course_id integer NOT NULL,
    user_id integer NOT NULL,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_course_enrollments_enrollment_status CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'active'::character varying, 'removed'::character varying])::text[])))
);


--
-- Name: course_enrollments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.course_enrollments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: course_enrollments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.course_enrollments_id_seq OWNED BY public.course_enrollments.id;


--
-- Name: course_instructors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.course_instructors (
    id integer NOT NULL,
    course_id integer NOT NULL,
    user_id integer NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: course_instructors_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.course_instructors_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: course_instructors_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.course_instructors_id_seq OWNED BY public.course_instructors.id;


--
-- Name: course_schedule_overrides; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.course_schedule_overrides (
    id integer NOT NULL,
    schedule_id integer NOT NULL,
    date date NOT NULL,
    status character varying(20) NOT NULL,
    replacement_start_time time without time zone,
    replacement_end_time time without time zone,
    replacement_location character varying(180),
    note character varying(500),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_course_schedule_overrides_override_status CHECK (((status)::text = ANY ((ARRAY['cancelled'::character varying, 'changed'::character varying])::text[]))),
    CONSTRAINT ck_course_schedule_overrides_override_times CHECK ((((replacement_start_time IS NULL) AND (replacement_end_time IS NULL)) OR ((replacement_start_time IS NOT NULL) AND (replacement_end_time IS NOT NULL) AND (replacement_start_time < replacement_end_time))))
);


--
-- Name: course_schedule_overrides_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.course_schedule_overrides_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: course_schedule_overrides_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.course_schedule_overrides_id_seq OWNED BY public.course_schedule_overrides.id;


--
-- Name: course_schedules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.course_schedules (
    id integer NOT NULL,
    course_id integer NOT NULL,
    day_of_week integer NOT NULL,
    start_time time without time zone NOT NULL,
    end_time time without time zone NOT NULL,
    location character varying(180) NOT NULL,
    effective_start_date date NOT NULL,
    effective_end_date date NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_course_schedules_schedule_dates CHECK ((effective_start_date <= effective_end_date)),
    CONSTRAINT ck_course_schedules_schedule_times CHECK ((start_time < end_time)),
    CONSTRAINT ck_course_schedules_schedule_weekday CHECK (((day_of_week >= 0) AND (day_of_week <= 6)))
);


--
-- Name: course_schedules_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.course_schedules_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: course_schedules_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.course_schedules_id_seq OWNED BY public.course_schedules.id;


--
-- Name: courses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.courses (
    id integer NOT NULL,
    subject_id integer NOT NULL,
    academic_term_id integer NOT NULL,
    code character varying(30) NOT NULL,
    section character varying(60) NOT NULL,
    title character varying(180) NOT NULL,
    description text,
    enrollment_mode character varying(30) DEFAULT 'closed'::character varying NOT NULL,
    join_code character varying(24) NOT NULL,
    status character varying(20) DEFAULT 'active'::character varying NOT NULL,
    created_by integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_courses_course_status CHECK (((status)::text = ANY ((ARRAY['active'::character varying, 'archived'::character varying])::text[]))),
    CONSTRAINT ck_courses_enrollment_mode CHECK (((enrollment_mode)::text = ANY ((ARRAY['open_with_code'::character varying, 'approval_required'::character varying, 'closed'::character varying])::text[])))
);


--
-- Name: courses_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.courses_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: courses_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.courses_id_seq OWNED BY public.courses.id;


--
-- Name: download_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.download_history (
    id integer NOT NULL,
    user_id integer NOT NULL,
    resource_id integer NOT NULL,
    downloaded_at timestamp with time zone DEFAULT now() NOT NULL,
    resource_file_id integer,
    resource_title_snapshot character varying(220),
    category_name_snapshot character varying(100),
    subject_name_snapshot character varying(150),
    subject_code_snapshot character varying(30),
    original_filename_snapshot character varying(255),
    extension_snapshot character varying(30),
    file_size_snapshot bigint
);


--
-- Name: download_history_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.download_history_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: download_history_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.download_history_id_seq OWNED BY public.download_history.id;


--
-- Name: external_identities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.external_identities (
    id integer NOT NULL,
    user_id integer NOT NULL,
    provider character varying(20) NOT NULL,
    subject character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_external_identities_external_provider CHECK (((provider)::text = 'google'::text))
);


--
-- Name: external_identities_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.external_identities_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: external_identities_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.external_identities_id_seq OWNED BY public.external_identities.id;


--
-- Name: lecturer_access_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lecturer_access_requests (
    id integer NOT NULL,
    user_id integer NOT NULL,
    reason text NOT NULL,
    department character varying(120),
    staff_identifier character varying(80),
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    reviewer_id integer,
    review_reason character varying(1000),
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_lecturer_access_requests_lecturer_request_status CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying, 'cancelled'::character varying])::text[])))
);


--
-- Name: lecturer_access_requests_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.lecturer_access_requests_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: lecturer_access_requests_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.lecturer_access_requests_id_seq OWNED BY public.lecturer_access_requests.id;


--
-- Name: media_progress; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.media_progress (
    id integer NOT NULL,
    user_id integer NOT NULL,
    resource_file_id integer NOT NULL,
    first_started_at timestamp with time zone NOT NULL,
    last_position_seconds double precision NOT NULL,
    max_position_seconds double precision NOT NULL,
    duration_seconds double precision,
    last_watched_at timestamp with time zone NOT NULL,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_media_progress_media_duration CHECK (((duration_seconds IS NULL) OR ((duration_seconds > (0)::double precision) AND (duration_seconds <= (86400)::double precision)))),
    CONSTRAINT ck_media_progress_media_positions CHECK (((last_position_seconds >= (0)::double precision) AND (max_position_seconds >= last_position_seconds) AND (max_position_seconds <= (86400)::double precision)))
);


--
-- Name: media_progress_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.media_progress_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: media_progress_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.media_progress_id_seq OWNED BY public.media_progress.id;


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifications (
    id integer NOT NULL,
    user_id integer NOT NULL,
    type character varying(60) NOT NULL,
    title character varying(180) NOT NULL,
    message character varying(500) NOT NULL,
    course_id integer,
    resource_id integer,
    question_id integer,
    read_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: notifications_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.notifications_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: notifications_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.notifications_id_seq OWNED BY public.notifications.id;


--
-- Name: oauth_attempts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.oauth_attempts (
    state_hash character varying(64) NOT NULL,
    user_id integer,
    session_id character varying(36),
    expires_at timestamp with time zone NOT NULL,
    consumed_at timestamp with time zone
);


--
-- Name: refresh_credentials; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.refresh_credentials (
    token_hash character varying(64) NOT NULL,
    session_id character varying(36) NOT NULL,
    created_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone
);


--
-- Name: resource_courses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resource_courses (
    resource_id integer NOT NULL,
    course_id integer NOT NULL
);


--
-- Name: resource_files; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resource_files (
    id integer NOT NULL,
    resource_id integer NOT NULL,
    original_filename character varying(255) NOT NULL,
    stored_filename character varying(255) NOT NULL,
    storage_path character varying(500) NOT NULL,
    mime_type character varying(150) NOT NULL,
    extension character varying(30) NOT NULL,
    file_size bigint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_resource_files_file_size_non_negative CHECK ((file_size >= 0))
);


--
-- Name: resource_files_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.resource_files_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: resource_files_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.resource_files_id_seq OWNED BY public.resource_files.id;


--
-- Name: resource_knowledge_chunks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resource_knowledge_chunks (
    id integer NOT NULL,
    knowledge_document_id integer NOT NULL,
    chunk_index integer NOT NULL,
    text text NOT NULL,
    source_locator character varying(100) NOT NULL,
    search_vector tsvector GENERATED ALWAYS AS (to_tsvector('simple'::regconfig, text)) STORED NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: resource_knowledge_chunks_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.resource_knowledge_chunks_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: resource_knowledge_chunks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.resource_knowledge_chunks_id_seq OWNED BY public.resource_knowledge_chunks.id;


--
-- Name: resource_knowledge_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resource_knowledge_documents (
    id integer NOT NULL,
    resource_file_id integer NOT NULL,
    status character varying(20) NOT NULL,
    extracted_at timestamp with time zone,
    extractor_version character varying(30) NOT NULL,
    error_summary character varying(180),
    content_hash character varying(64),
    character_count integer DEFAULT 0 NOT NULL,
    chunk_count integer DEFAULT 0 NOT NULL,
    CONSTRAINT ck_resource_knowledge_documents_knowledge_status CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'ready'::character varying, 'failed'::character varying, 'not_supported'::character varying])::text[])))
);


--
-- Name: resource_knowledge_documents_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.resource_knowledge_documents_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: resource_knowledge_documents_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.resource_knowledge_documents_id_seq OWNED BY public.resource_knowledge_documents.id;


--
-- Name: resource_question_replies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resource_question_replies (
    id integer NOT NULL,
    question_id integer NOT NULL,
    author_id integer NOT NULL,
    body text NOT NULL,
    is_hidden boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: resource_question_replies_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.resource_question_replies_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: resource_question_replies_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.resource_question_replies_id_seq OWNED BY public.resource_question_replies.id;


--
-- Name: resource_questions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resource_questions (
    id integer NOT NULL,
    resource_id integer NOT NULL,
    course_id integer,
    author_id integer NOT NULL,
    title character varying(180) NOT NULL,
    body text NOT NULL,
    status character varying(20) DEFAULT 'open'::character varying NOT NULL,
    is_pinned boolean DEFAULT false NOT NULL,
    is_hidden boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_resource_questions_question_status CHECK (((status)::text = ANY ((ARRAY['open'::character varying, 'resolved'::character varying])::text[])))
);


--
-- Name: resource_questions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.resource_questions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: resource_questions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.resource_questions_id_seq OWNED BY public.resource_questions.id;


--
-- Name: resource_reviews; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resource_reviews (
    id integer NOT NULL,
    resource_id integer NOT NULL,
    reviewer_id integer NOT NULL,
    decision public.review_decision NOT NULL,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: resource_reviews_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.resource_reviews_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: resource_reviews_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.resource_reviews_id_seq OWNED BY public.resource_reviews.id;


--
-- Name: resource_view_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resource_view_history (
    id integer NOT NULL,
    user_id integer NOT NULL,
    resource_id integer NOT NULL,
    viewed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: resource_view_history_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.resource_view_history_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: resource_view_history_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.resource_view_history_id_seq OWNED BY public.resource_view_history.id;


--
-- Name: resources; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resources (
    id integer NOT NULL,
    title character varying(220) NOT NULL,
    description text,
    uploader_id integer NOT NULL,
    category_id integer NOT NULL,
    subject_id integer NOT NULL,
    status public.resource_status DEFAULT 'pending'::public.resource_status NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    approved_at timestamp with time zone,
    approved_by integer,
    rejection_reason text,
    visibility character varying(20) DEFAULT 'public'::character varying NOT NULL,
    CONSTRAINT ck_resources_resource_visibility CHECK (((visibility)::text = ANY ((ARRAY['public'::character varying, 'course'::character varying])::text[])))
);


--
-- Name: resources_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.resources_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: resources_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.resources_id_seq OWNED BY public.resources.id;


--
-- Name: saved_resources; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.saved_resources (
    id integer NOT NULL,
    user_id integer NOT NULL,
    resource_id integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: saved_resources_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.saved_resources_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: saved_resources_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.saved_resources_id_seq OWNED BY public.saved_resources.id;


--
-- Name: subjects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subjects (
    id integer NOT NULL,
    name character varying(150) NOT NULL,
    code character varying(30) NOT NULL,
    description text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: subjects_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.subjects_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: subjects_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.subjects_id_seq OWNED BY public.subjects.id;


--
-- Name: user_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_sessions (
    id character varying(36) NOT NULL,
    user_id integer NOT NULL,
    created_at timestamp with time zone NOT NULL,
    last_seen_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    device_label character varying(100) NOT NULL,
    auth_method character varying(20) NOT NULL,
    remember_me boolean NOT NULL
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id integer NOT NULL,
    full_name character varying(120) NOT NULL,
    email character varying(320) NOT NULL,
    hashed_password character varying(255),
    role public.user_role DEFAULT 'student'::public.user_role NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    email_verified_at timestamp with time zone,
    last_login_at timestamp with time zone,
    password_changed_at timestamp with time zone
);


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--
-- Name: academic_terms id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academic_terms ALTER COLUMN id SET DEFAULT nextval('public.academic_terms_id_seq'::regclass);


--
-- Name: assistant_exchanges id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assistant_exchanges ALTER COLUMN id SET DEFAULT nextval('public.assistant_exchanges_id_seq'::regclass);


--
-- Name: categories id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories ALTER COLUMN id SET DEFAULT nextval('public.categories_id_seq'::regclass);


--
-- Name: course_announcements id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_announcements ALTER COLUMN id SET DEFAULT nextval('public.course_announcements_id_seq'::regclass);


--
-- Name: course_enrollments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_enrollments ALTER COLUMN id SET DEFAULT nextval('public.course_enrollments_id_seq'::regclass);


--
-- Name: course_instructors id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_instructors ALTER COLUMN id SET DEFAULT nextval('public.course_instructors_id_seq'::regclass);


--
-- Name: course_schedule_overrides id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_schedule_overrides ALTER COLUMN id SET DEFAULT nextval('public.course_schedule_overrides_id_seq'::regclass);


--
-- Name: course_schedules id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_schedules ALTER COLUMN id SET DEFAULT nextval('public.course_schedules_id_seq'::regclass);


--
-- Name: courses id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.courses ALTER COLUMN id SET DEFAULT nextval('public.courses_id_seq'::regclass);


--
-- Name: download_history id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.download_history ALTER COLUMN id SET DEFAULT nextval('public.download_history_id_seq'::regclass);


--
-- Name: external_identities id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.external_identities ALTER COLUMN id SET DEFAULT nextval('public.external_identities_id_seq'::regclass);


--
-- Name: lecturer_access_requests id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lecturer_access_requests ALTER COLUMN id SET DEFAULT nextval('public.lecturer_access_requests_id_seq'::regclass);


--
-- Name: media_progress id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_progress ALTER COLUMN id SET DEFAULT nextval('public.media_progress_id_seq'::regclass);


--
-- Name: notifications id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications ALTER COLUMN id SET DEFAULT nextval('public.notifications_id_seq'::regclass);


--
-- Name: resource_files id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_files ALTER COLUMN id SET DEFAULT nextval('public.resource_files_id_seq'::regclass);


--
-- Name: resource_knowledge_chunks id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_knowledge_chunks ALTER COLUMN id SET DEFAULT nextval('public.resource_knowledge_chunks_id_seq'::regclass);


--
-- Name: resource_knowledge_documents id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_knowledge_documents ALTER COLUMN id SET DEFAULT nextval('public.resource_knowledge_documents_id_seq'::regclass);


--
-- Name: resource_question_replies id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_question_replies ALTER COLUMN id SET DEFAULT nextval('public.resource_question_replies_id_seq'::regclass);


--
-- Name: resource_questions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_questions ALTER COLUMN id SET DEFAULT nextval('public.resource_questions_id_seq'::regclass);


--
-- Name: resource_reviews id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_reviews ALTER COLUMN id SET DEFAULT nextval('public.resource_reviews_id_seq'::regclass);


--
-- Name: resource_view_history id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_view_history ALTER COLUMN id SET DEFAULT nextval('public.resource_view_history_id_seq'::regclass);


--
-- Name: resources id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resources ALTER COLUMN id SET DEFAULT nextval('public.resources_id_seq'::regclass);


--
-- Name: saved_resources id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.saved_resources ALTER COLUMN id SET DEFAULT nextval('public.saved_resources_id_seq'::regclass);


--
-- Name: subjects id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subjects ALTER COLUMN id SET DEFAULT nextval('public.subjects_id_seq'::regclass);


--
-- Name: users id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--
-- Name: alembic_version alembic_version_pkc; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.alembic_version
    ADD CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num);


--
-- Name: academic_terms pk_academic_terms; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academic_terms
    ADD CONSTRAINT pk_academic_terms PRIMARY KEY (id);


--
-- Name: account_tokens pk_account_tokens; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_tokens
    ADD CONSTRAINT pk_account_tokens PRIMARY KEY (token_hash);


--
-- Name: assistant_exchanges pk_assistant_exchanges; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assistant_exchanges
    ADD CONSTRAINT pk_assistant_exchanges PRIMARY KEY (id);


--
-- Name: categories pk_categories; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT pk_categories PRIMARY KEY (id);


--
-- Name: course_announcements pk_course_announcements; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_announcements
    ADD CONSTRAINT pk_course_announcements PRIMARY KEY (id);


--
-- Name: course_enrollments pk_course_enrollments; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_enrollments
    ADD CONSTRAINT pk_course_enrollments PRIMARY KEY (id);


--
-- Name: course_instructors pk_course_instructors; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_instructors
    ADD CONSTRAINT pk_course_instructors PRIMARY KEY (id);


--
-- Name: course_schedule_overrides pk_course_schedule_overrides; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_schedule_overrides
    ADD CONSTRAINT pk_course_schedule_overrides PRIMARY KEY (id);


--
-- Name: course_schedules pk_course_schedules; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_schedules
    ADD CONSTRAINT pk_course_schedules PRIMARY KEY (id);


--
-- Name: courses pk_courses; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.courses
    ADD CONSTRAINT pk_courses PRIMARY KEY (id);


--
-- Name: download_history pk_download_history; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.download_history
    ADD CONSTRAINT pk_download_history PRIMARY KEY (id);


--
-- Name: external_identities pk_external_identities; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.external_identities
    ADD CONSTRAINT pk_external_identities PRIMARY KEY (id);


--
-- Name: lecturer_access_requests pk_lecturer_access_requests; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lecturer_access_requests
    ADD CONSTRAINT pk_lecturer_access_requests PRIMARY KEY (id);


--
-- Name: media_progress pk_media_progress; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_progress
    ADD CONSTRAINT pk_media_progress PRIMARY KEY (id);


--
-- Name: notifications pk_notifications; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT pk_notifications PRIMARY KEY (id);


--
-- Name: oauth_attempts pk_oauth_attempts; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_attempts
    ADD CONSTRAINT pk_oauth_attempts PRIMARY KEY (state_hash);


--
-- Name: refresh_credentials pk_refresh_credentials; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_credentials
    ADD CONSTRAINT pk_refresh_credentials PRIMARY KEY (token_hash);


--
-- Name: resource_courses pk_resource_courses; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_courses
    ADD CONSTRAINT pk_resource_courses PRIMARY KEY (resource_id, course_id);


--
-- Name: resource_files pk_resource_files; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_files
    ADD CONSTRAINT pk_resource_files PRIMARY KEY (id);


--
-- Name: resource_knowledge_chunks pk_resource_knowledge_chunks; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_knowledge_chunks
    ADD CONSTRAINT pk_resource_knowledge_chunks PRIMARY KEY (id);


--
-- Name: resource_knowledge_documents pk_resource_knowledge_documents; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_knowledge_documents
    ADD CONSTRAINT pk_resource_knowledge_documents PRIMARY KEY (id);


--
-- Name: resource_question_replies pk_resource_question_replies; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_question_replies
    ADD CONSTRAINT pk_resource_question_replies PRIMARY KEY (id);


--
-- Name: resource_questions pk_resource_questions; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_questions
    ADD CONSTRAINT pk_resource_questions PRIMARY KEY (id);


--
-- Name: resource_reviews pk_resource_reviews; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_reviews
    ADD CONSTRAINT pk_resource_reviews PRIMARY KEY (id);


--
-- Name: resource_view_history pk_resource_view_history; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_view_history
    ADD CONSTRAINT pk_resource_view_history PRIMARY KEY (id);


--
-- Name: resources pk_resources; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resources
    ADD CONSTRAINT pk_resources PRIMARY KEY (id);


--
-- Name: saved_resources pk_saved_resources; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.saved_resources
    ADD CONSTRAINT pk_saved_resources PRIMARY KEY (id);


--
-- Name: subjects pk_subjects; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subjects
    ADD CONSTRAINT pk_subjects PRIMARY KEY (id);


--
-- Name: user_sessions pk_user_sessions; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT pk_user_sessions PRIMARY KEY (id);


--
-- Name: users pk_users; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT pk_users PRIMARY KEY (id);


--
-- Name: academic_terms uq_academic_terms_code; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academic_terms
    ADD CONSTRAINT uq_academic_terms_code UNIQUE (code);


--
-- Name: categories uq_categories_name; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT uq_categories_name UNIQUE (name);


--
-- Name: course_enrollments uq_course_enrollment; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_enrollments
    ADD CONSTRAINT uq_course_enrollment UNIQUE (course_id, user_id);


--
-- Name: course_instructors uq_course_instructor; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_instructors
    ADD CONSTRAINT uq_course_instructor UNIQUE (course_id, user_id);


--
-- Name: courses uq_courses_join_code; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.courses
    ADD CONSTRAINT uq_courses_join_code UNIQUE (join_code);


--
-- Name: courses uq_courses_term_code_section; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.courses
    ADD CONSTRAINT uq_courses_term_code_section UNIQUE (academic_term_id, code, section);


--
-- Name: external_identities uq_external_provider_subject; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.external_identities
    ADD CONSTRAINT uq_external_provider_subject UNIQUE (provider, subject);


--
-- Name: external_identities uq_external_user_provider; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.external_identities
    ADD CONSTRAINT uq_external_user_provider UNIQUE (user_id, provider);


--
-- Name: resource_knowledge_chunks uq_knowledge_chunk_order; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_knowledge_chunks
    ADD CONSTRAINT uq_knowledge_chunk_order UNIQUE (knowledge_document_id, chunk_index);


--
-- Name: media_progress uq_media_progress_user_file; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_progress
    ADD CONSTRAINT uq_media_progress_user_file UNIQUE (user_id, resource_file_id);


--
-- Name: resource_files uq_resource_files_stored_filename; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_files
    ADD CONSTRAINT uq_resource_files_stored_filename UNIQUE (stored_filename);


--
-- Name: resource_knowledge_documents uq_resource_knowledge_documents_resource_file_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_knowledge_documents
    ADD CONSTRAINT uq_resource_knowledge_documents_resource_file_id UNIQUE (resource_file_id);


--
-- Name: saved_resources uq_saved_resources_user_resource; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.saved_resources
    ADD CONSTRAINT uq_saved_resources_user_resource UNIQUE (user_id, resource_id);


--
-- Name: course_schedule_overrides uq_schedule_override_date; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_schedule_overrides
    ADD CONSTRAINT uq_schedule_override_date UNIQUE (schedule_id, date);


--
-- Name: ix_account_tokens_expires_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_account_tokens_expires_at ON public.account_tokens USING btree (expires_at);


--
-- Name: ix_account_tokens_user_purpose; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_account_tokens_user_purpose ON public.account_tokens USING btree (user_id, purpose);


--
-- Name: ix_announcements_course_pinned_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_announcements_course_pinned_time ON public.course_announcements USING btree (course_id, is_pinned, created_at);


--
-- Name: ix_assistant_exchanges_user_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_assistant_exchanges_user_created ON public.assistant_exchanges USING btree (user_id, created_at);


--
-- Name: ix_categories_slug; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_categories_slug ON public.categories USING btree (slug);


--
-- Name: ix_course_enrollments_course_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_course_enrollments_course_status ON public.course_enrollments USING btree (course_id, status);


--
-- Name: ix_course_enrollments_user_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_course_enrollments_user_status ON public.course_enrollments USING btree (user_id, status);


--
-- Name: ix_course_instructors_course_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_course_instructors_course_id ON public.course_instructors USING btree (course_id);


--
-- Name: ix_course_instructors_user_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_course_instructors_user_active ON public.course_instructors USING btree (user_id, is_active);


--
-- Name: ix_course_schedules_course_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_course_schedules_course_id ON public.course_schedules USING btree (course_id);


--
-- Name: ix_courses_subject_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_courses_subject_id ON public.courses USING btree (subject_id);


--
-- Name: ix_courses_term_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_courses_term_status ON public.courses USING btree (academic_term_id, status);


--
-- Name: ix_download_history_downloaded_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_download_history_downloaded_at ON public.download_history USING btree (downloaded_at);


--
-- Name: ix_download_history_resource_file_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_download_history_resource_file_id ON public.download_history USING btree (resource_file_id);


--
-- Name: ix_download_history_resource_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_download_history_resource_id ON public.download_history USING btree (resource_id);


--
-- Name: ix_download_history_user_downloaded; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_download_history_user_downloaded ON public.download_history USING btree (user_id, downloaded_at);


--
-- Name: ix_download_history_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_download_history_user_id ON public.download_history USING btree (user_id);


--
-- Name: ix_knowledge_chunks_search; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_knowledge_chunks_search ON public.resource_knowledge_chunks USING gin (search_vector);


--
-- Name: ix_lecturer_access_requests_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_lecturer_access_requests_user_id ON public.lecturer_access_requests USING btree (user_id);


--
-- Name: ix_lecturer_requests_status_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_lecturer_requests_status_created ON public.lecturer_access_requests USING btree (status, created_at);


--
-- Name: ix_media_progress_resource_file_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_media_progress_resource_file_id ON public.media_progress USING btree (resource_file_id);


--
-- Name: ix_notifications_user_read_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_notifications_user_read_time ON public.notifications USING btree (user_id, read_at, created_at);


--
-- Name: ix_oauth_attempts_expires_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_oauth_attempts_expires_at ON public.oauth_attempts USING btree (expires_at);


--
-- Name: ix_questions_course_status_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_questions_course_status_time ON public.resource_questions USING btree (course_id, status, created_at);


--
-- Name: ix_questions_resource_course; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_questions_resource_course ON public.resource_questions USING btree (resource_id, course_id);


--
-- Name: ix_refresh_credentials_session_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_refresh_credentials_session_id ON public.refresh_credentials USING btree (session_id);


--
-- Name: ix_resource_courses_course_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resource_courses_course_id ON public.resource_courses USING btree (course_id);


--
-- Name: ix_resource_files_resource_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resource_files_resource_id ON public.resource_files USING btree (resource_id);


--
-- Name: ix_resource_question_replies_question_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resource_question_replies_question_id ON public.resource_question_replies USING btree (question_id);


--
-- Name: ix_resource_reviews_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resource_reviews_created_at ON public.resource_reviews USING btree (created_at);


--
-- Name: ix_resource_reviews_resource_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resource_reviews_resource_created_at ON public.resource_reviews USING btree (resource_id, created_at);


--
-- Name: ix_resource_reviews_resource_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resource_reviews_resource_id ON public.resource_reviews USING btree (resource_id);


--
-- Name: ix_resource_reviews_reviewer_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resource_reviews_reviewer_id ON public.resource_reviews USING btree (reviewer_id);


--
-- Name: ix_resource_view_history_resource_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resource_view_history_resource_id ON public.resource_view_history USING btree (resource_id);


--
-- Name: ix_resource_view_history_resource_viewed; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resource_view_history_resource_viewed ON public.resource_view_history USING btree (resource_id, viewed_at);


--
-- Name: ix_resource_view_history_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resource_view_history_user_id ON public.resource_view_history USING btree (user_id);


--
-- Name: ix_resource_view_history_user_resource_viewed; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resource_view_history_user_resource_viewed ON public.resource_view_history USING btree (user_id, resource_id, viewed_at);


--
-- Name: ix_resource_view_history_user_viewed; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resource_view_history_user_viewed ON public.resource_view_history USING btree (user_id, viewed_at);


--
-- Name: ix_resources_approved_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resources_approved_by ON public.resources USING btree (approved_by);


--
-- Name: ix_resources_category_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resources_category_id ON public.resources USING btree (category_id);


--
-- Name: ix_resources_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resources_status ON public.resources USING btree (status);


--
-- Name: ix_resources_status_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resources_status_created_at ON public.resources USING btree (status, created_at);


--
-- Name: ix_resources_status_updated_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resources_status_updated_at ON public.resources USING btree (status, updated_at);


--
-- Name: ix_resources_subject_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resources_subject_id ON public.resources USING btree (subject_id);


--
-- Name: ix_resources_title; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resources_title ON public.resources USING btree (title);


--
-- Name: ix_resources_uploader_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resources_uploader_created_at ON public.resources USING btree (uploader_id, created_at);


--
-- Name: ix_resources_uploader_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resources_uploader_id ON public.resources USING btree (uploader_id);


--
-- Name: ix_resources_visibility; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_resources_visibility ON public.resources USING btree (visibility);


--
-- Name: ix_saved_resources_resource_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_saved_resources_resource_id ON public.saved_resources USING btree (resource_id);


--
-- Name: ix_saved_resources_user_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_saved_resources_user_created ON public.saved_resources USING btree (user_id, created_at);


--
-- Name: ix_saved_resources_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_saved_resources_user_id ON public.saved_resources USING btree (user_id);


--
-- Name: ix_subjects_code; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_subjects_code ON public.subjects USING btree (code);


--
-- Name: ix_user_sessions_user_expiry; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_user_sessions_user_expiry ON public.user_sessions USING btree (user_id, expires_at);


--
-- Name: ix_users_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_users_email ON public.users USING btree (email);


--
-- Name: ix_users_role; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_users_role ON public.users USING btree (role);


--
-- Name: uq_lecturer_request_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_lecturer_request_pending ON public.lecturer_access_requests USING btree (user_id) WHERE ((status)::text = 'pending'::text);


--
-- Name: account_tokens fk_account_tokens_user_id_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_tokens
    ADD CONSTRAINT fk_account_tokens_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: assistant_exchanges fk_assistant_exchanges_user_id_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assistant_exchanges
    ADD CONSTRAINT fk_assistant_exchanges_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: course_announcements fk_course_announcements_author_id_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_announcements
    ADD CONSTRAINT fk_course_announcements_author_id_users FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: course_announcements fk_course_announcements_course_id_courses; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_announcements
    ADD CONSTRAINT fk_course_announcements_course_id_courses FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE RESTRICT;


--
-- Name: course_enrollments fk_course_enrollments_course_id_courses; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_enrollments
    ADD CONSTRAINT fk_course_enrollments_course_id_courses FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE RESTRICT;


--
-- Name: course_enrollments fk_course_enrollments_user_id_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_enrollments
    ADD CONSTRAINT fk_course_enrollments_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: course_instructors fk_course_instructors_course_id_courses; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_instructors
    ADD CONSTRAINT fk_course_instructors_course_id_courses FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE RESTRICT;


--
-- Name: course_instructors fk_course_instructors_user_id_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_instructors
    ADD CONSTRAINT fk_course_instructors_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: course_schedule_overrides fk_course_schedule_overrides_schedule_id_course_schedules; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_schedule_overrides
    ADD CONSTRAINT fk_course_schedule_overrides_schedule_id_course_schedules FOREIGN KEY (schedule_id) REFERENCES public.course_schedules(id) ON DELETE RESTRICT;


--
-- Name: course_schedules fk_course_schedules_course_id_courses; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_schedules
    ADD CONSTRAINT fk_course_schedules_course_id_courses FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE RESTRICT;


--
-- Name: courses fk_courses_academic_term_id_academic_terms; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.courses
    ADD CONSTRAINT fk_courses_academic_term_id_academic_terms FOREIGN KEY (academic_term_id) REFERENCES public.academic_terms(id) ON DELETE RESTRICT;


--
-- Name: courses fk_courses_created_by_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.courses
    ADD CONSTRAINT fk_courses_created_by_users FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: courses fk_courses_subject_id_subjects; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.courses
    ADD CONSTRAINT fk_courses_subject_id_subjects FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE RESTRICT;


--
-- Name: download_history fk_download_history_resource_file_id_resource_files; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.download_history
    ADD CONSTRAINT fk_download_history_resource_file_id_resource_files FOREIGN KEY (resource_file_id) REFERENCES public.resource_files(id) ON DELETE SET NULL;


--
-- Name: download_history fk_download_history_resource_id_resources; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.download_history
    ADD CONSTRAINT fk_download_history_resource_id_resources FOREIGN KEY (resource_id) REFERENCES public.resources(id) ON DELETE CASCADE;


--
-- Name: download_history fk_download_history_user_id_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.download_history
    ADD CONSTRAINT fk_download_history_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: external_identities fk_external_identities_user_id_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.external_identities
    ADD CONSTRAINT fk_external_identities_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: lecturer_access_requests fk_lecturer_access_requests_reviewer_id_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lecturer_access_requests
    ADD CONSTRAINT fk_lecturer_access_requests_reviewer_id_users FOREIGN KEY (reviewer_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: lecturer_access_requests fk_lecturer_access_requests_user_id_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lecturer_access_requests
    ADD CONSTRAINT fk_lecturer_access_requests_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: media_progress fk_media_progress_resource_file_id_resource_files; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_progress
    ADD CONSTRAINT fk_media_progress_resource_file_id_resource_files FOREIGN KEY (resource_file_id) REFERENCES public.resource_files(id) ON DELETE CASCADE;


--
-- Name: media_progress fk_media_progress_user_id_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_progress
    ADD CONSTRAINT fk_media_progress_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: notifications fk_notifications_course_id_courses; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT fk_notifications_course_id_courses FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE SET NULL;


--
-- Name: notifications fk_notifications_question_id_resource_questions; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT fk_notifications_question_id_resource_questions FOREIGN KEY (question_id) REFERENCES public.resource_questions(id) ON DELETE SET NULL;


--
-- Name: notifications fk_notifications_resource_id_resources; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT fk_notifications_resource_id_resources FOREIGN KEY (resource_id) REFERENCES public.resources(id) ON DELETE SET NULL;


--
-- Name: notifications fk_notifications_user_id_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT fk_notifications_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: oauth_attempts fk_oauth_attempts_session_id_user_sessions; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_attempts
    ADD CONSTRAINT fk_oauth_attempts_session_id_user_sessions FOREIGN KEY (session_id) REFERENCES public.user_sessions(id) ON DELETE CASCADE;


--
-- Name: oauth_attempts fk_oauth_attempts_user_id_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_attempts
    ADD CONSTRAINT fk_oauth_attempts_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: refresh_credentials fk_refresh_credentials_session_id_user_sessions; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_credentials
    ADD CONSTRAINT fk_refresh_credentials_session_id_user_sessions FOREIGN KEY (session_id) REFERENCES public.user_sessions(id) ON DELETE CASCADE;


--
-- Name: resource_courses fk_resource_courses_course_id_courses; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_courses
    ADD CONSTRAINT fk_resource_courses_course_id_courses FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE RESTRICT;


--
-- Name: resource_courses fk_resource_courses_resource_id_resources; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_courses
    ADD CONSTRAINT fk_resource_courses_resource_id_resources FOREIGN KEY (resource_id) REFERENCES public.resources(id) ON DELETE CASCADE;


--
-- Name: resource_files fk_resource_files_resource_id_resources; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_files
    ADD CONSTRAINT fk_resource_files_resource_id_resources FOREIGN KEY (resource_id) REFERENCES public.resources(id) ON DELETE CASCADE;


--
-- Name: resource_knowledge_chunks fk_resource_knowledge_chunks_knowledge_document_id_reso_5344; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_knowledge_chunks
    ADD CONSTRAINT fk_resource_knowledge_chunks_knowledge_document_id_reso_5344 FOREIGN KEY (knowledge_document_id) REFERENCES public.resource_knowledge_documents(id) ON DELETE CASCADE;


--
-- Name: resource_knowledge_documents fk_resource_knowledge_documents_resource_file_id_resource_files; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_knowledge_documents
    ADD CONSTRAINT fk_resource_knowledge_documents_resource_file_id_resource_files FOREIGN KEY (resource_file_id) REFERENCES public.resource_files(id) ON DELETE CASCADE;


--
-- Name: resource_question_replies fk_resource_question_replies_author_id_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_question_replies
    ADD CONSTRAINT fk_resource_question_replies_author_id_users FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: resource_question_replies fk_resource_question_replies_question_id_resource_questions; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_question_replies
    ADD CONSTRAINT fk_resource_question_replies_question_id_resource_questions FOREIGN KEY (question_id) REFERENCES public.resource_questions(id) ON DELETE RESTRICT;


--
-- Name: resource_questions fk_resource_questions_author_id_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_questions
    ADD CONSTRAINT fk_resource_questions_author_id_users FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: resource_questions fk_resource_questions_course_id_courses; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_questions
    ADD CONSTRAINT fk_resource_questions_course_id_courses FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE RESTRICT;


--
-- Name: resource_questions fk_resource_questions_resource_id_resources; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_questions
    ADD CONSTRAINT fk_resource_questions_resource_id_resources FOREIGN KEY (resource_id) REFERENCES public.resources(id) ON DELETE RESTRICT;


--
-- Name: resource_reviews fk_resource_reviews_resource_id_resources; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_reviews
    ADD CONSTRAINT fk_resource_reviews_resource_id_resources FOREIGN KEY (resource_id) REFERENCES public.resources(id) ON DELETE CASCADE;


--
-- Name: resource_reviews fk_resource_reviews_reviewer_id_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_reviews
    ADD CONSTRAINT fk_resource_reviews_reviewer_id_users FOREIGN KEY (reviewer_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: resource_view_history fk_resource_view_history_resource_id_resources; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_view_history
    ADD CONSTRAINT fk_resource_view_history_resource_id_resources FOREIGN KEY (resource_id) REFERENCES public.resources(id) ON DELETE CASCADE;


--
-- Name: resource_view_history fk_resource_view_history_user_id_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resource_view_history
    ADD CONSTRAINT fk_resource_view_history_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: resources fk_resources_approved_by_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resources
    ADD CONSTRAINT fk_resources_approved_by_users FOREIGN KEY (approved_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: resources fk_resources_category_id_categories; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resources
    ADD CONSTRAINT fk_resources_category_id_categories FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE RESTRICT;


--
-- Name: resources fk_resources_subject_id_subjects; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resources
    ADD CONSTRAINT fk_resources_subject_id_subjects FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE RESTRICT;


--
-- Name: resources fk_resources_uploader_id_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resources
    ADD CONSTRAINT fk_resources_uploader_id_users FOREIGN KEY (uploader_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: saved_resources fk_saved_resources_resource_id_resources; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.saved_resources
    ADD CONSTRAINT fk_saved_resources_resource_id_resources FOREIGN KEY (resource_id) REFERENCES public.resources(id) ON DELETE CASCADE;


--
-- Name: saved_resources fk_saved_resources_user_id_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.saved_resources
    ADD CONSTRAINT fk_saved_resources_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_sessions fk_user_sessions_user_id_users; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT fk_user_sessions_user_id_users FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

-- Prisma records this migration on the same connection after executing the dump.
SET search_path = public;
