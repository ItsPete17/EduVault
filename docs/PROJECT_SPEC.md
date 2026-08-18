# EduVault Project Specification

## Problem

University learning materials are often spread across email, chat groups, course portals, and personal drives. Students struggle to locate the latest trusted version, lecturers lack one consistent publishing workflow, and administrators have limited oversight of shared academic files.

## Objective

EduVault will provide a single, searchable, role-aware learning resource library. It will make approved resources easy for students to discover while giving lecturers and administrators a clear upload and review process.

## Target users

### Student

- Search and filter approved resources
- View resource information and preview supported files
- Download authorized materials
- Review download history and, later, save favorites

### Lecturer

- Upload files with titles, descriptions, categories, and subjects
- Edit or remove owned resources
- Track pending, approved, rejected, and archived states
- See an administrator's rejection reason

### Administrator

- Review pending uploads and approve or reject them with a reason
- Manage users, roles, categories, and subjects
- Archive resources and monitor download/activity records
- Review useful platform statistics

## Planned features

- Public landing page and authenticated application shell
- Registration, login, JWT sessions, password hashing, and role authorization
- Category and subject management
- Resource metadata CRUD and multi-file support
- Private local file storage behind a replaceable storage interface
- Administrator approval queue
- Student library search, filters, previews, and authorized downloads
- Download history, favorites, activity records, and useful statistics
- Responsive light, dark, and system themes

Phase 1 reference mocks remain isolated for design history. Since Phase 3, the production library, resource details, lecturer workspace, and catalog administration use the versioned API and PostgreSQL records.

## Resource lifecycle

```mermaid
stateDiagram-v2
    [*] --> Pending: Lecturer uploads
    Pending --> Approved: Administrator approves
    Pending --> Rejected: Administrator rejects
    Rejected --> Pending: Lecturer revises and resubmits
    Approved --> Archived: Administrator archives
    Rejected --> Archived: Resource retired
    Archived --> [*]
```

Only approved resources appear in the public/student library. Phase 3 implements metadata creation, ownership, safe archival, and resubmission transitions; the administrator approval/rejection interface remains reserved for Phase 5.

## Major entities

- **User:** identity, role, active state, and ownership/audit relationships
- **Category:** broad material classification such as Lecture Notes or Lab Materials
- **Subject:** academic course information, including a unique code
- **Resource:** title, description, uploader, classification, moderation state, and review information
- **ResourceFile:** private storage metadata for one file attached to a resource
- **DownloadHistory:** audit record connecting a user, resource, and download time

## Architecture

```text
React + Vite + TypeScript
           |
           | REST / JSON at /api/v1
           v
       FastAPI
        /    \
       v      v
PostgreSQL   Private file storage
```

The system is a modular monolith, not a microservice system. FastAPI controls file authorization and access. The storage service boundary allows local storage to be replaced later without changing route or business logic.
