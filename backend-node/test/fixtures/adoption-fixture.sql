-- Synthetic Phase 1-12 data. Used only in a newly owned disposable database.
INSERT INTO users(id,full_name,email,role,is_active,email_verified_at) VALUES
 (1,'Historical Student','historical.student@example.edu','student',true,'2026-08-01T02:03:04.123456Z'),
 (2,'Historical Lecturer','historical.lecturer@example.edu','lecturer',true,'2026-08-01T02:03:04.123456Z'),
 (3,'Historical Admin','historical.admin@example.edu','admin',true,'2026-08-01T02:03:04.123456Z'),
 (4,'Inactive Student','inactive@example.edu','student',false,'2026-08-01T02:03:04.123456Z'),
 (5,'Removed Student','removed@example.edu','student',true,'2026-08-01T02:03:04.123456Z'),
 (6,'Unverified Student','unverified@example.edu','student',true,NULL);
INSERT INTO categories(id,name,slug) VALUES(1,'Historical documents','historical');
INSERT INTO subjects(id,name,code) VALUES(1,'Historical computing','HC13');
INSERT INTO academic_terms(id,name,code,start_date,end_date) VALUES(1,'Historical term','H13','2026-08-01','2026-12-31');
INSERT INTO courses(id,subject_id,academic_term_id,code,section,title,join_code,created_by,status) VALUES
 (1,1,1,'HC13','A','Current historical course','HISTORICALA',2,'active'),
 (2,1,1,'HC13','B','Archived historical course','HISTORICALB',2,'archived');
INSERT INTO course_instructors(course_id,user_id,is_active) VALUES(1,2,true),(2,2,false);
INSERT INTO course_enrollments(course_id,user_id,status) VALUES(1,1,'active'),(1,4,'active'),(1,5,'removed'),(2,1,'removed'),(1,6,'pending');
INSERT INTO resources(id,title,description,uploader_id,category_id,subject_id,status,visibility,approved_by,approved_at,rejection_reason) VALUES
 (1,'Approved historical algorithms','Unicode preserved: thuật toán',2,1,1,'approved','course',3,'2026-08-12T12:13:14.123456Z',NULL),
 (2,'Pending historical resource','Never public',2,1,1,'pending','public',NULL,NULL,NULL),
 (3,'Rejected historical resource','Preserve rejection',2,1,1,'rejected','public',NULL,NULL,'Historical rejection reason'),
 (4,'Archived historical resource','Preserve ownership',2,1,1,'archived','public',NULL,NULL,NULL);
INSERT INTO resource_courses(resource_id,course_id) VALUES(1,1),(1,2);
INSERT INTO resource_reviews(resource_id,reviewer_id,decision,reason) VALUES(1,3,'rejected','Original review reason'),(1,3,'approved',NULL),(3,3,'rejected','Historical rejection reason');
INSERT INTO resource_files(id,resource_id,original_filename,stored_filename,storage_path,mime_type,extension,file_size) VALUES
 (1,1,'Historical notes.docx','historical-private.docx','resources/1/historical-private.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document','docx',1),
 (2,1,'Historical video.mp4','historical-private.mp4','resources/1/historical-private.mp4','video/mp4','mp4',20);
INSERT INTO download_history(user_id,resource_id,resource_file_id,resource_title_snapshot,category_name_snapshot,subject_name_snapshot,subject_code_snapshot,original_filename_snapshot,extension_snapshot,file_size_snapshot) VALUES
 (1,1,1,'Immutable downloaded title','Old category','Old subject','OLD','Old lecture.docx','docx',1),
 (1,1,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
INSERT INTO resource_view_history(user_id,resource_id,viewed_at) VALUES(1,1,'2026-08-01T05:06:07.123456Z'),(1,1,'2026-08-02T05:06:07.123456Z');
INSERT INTO saved_resources(user_id,resource_id) VALUES(1,1),(1,4);
INSERT INTO course_schedules(id,course_id,day_of_week,start_time,end_time,location,effective_start_date,effective_end_date) VALUES
 (1,1,0,'09:00:00.123456','10:00:00.234567','Historical room','2026-08-01','2026-12-31');
INSERT INTO course_schedule_overrides(schedule_id,date,status,note) VALUES(1,'2026-08-03','cancelled','Original cancellation note');
INSERT INTO course_announcements(course_id,author_id,title,body,is_archived) VALUES(1,2,'Historical announcement','Historical body',false),(1,2,'Archived announcement','Preserved text',true);
INSERT INTO resource_questions(id,resource_id,course_id,author_id,title,body,status,is_hidden) VALUES
 (1,1,1,1,'Historical question','Preserved question body','resolved',false),(2,1,2,1,'Hidden historical question','Preserved moderated body','open',true);
INSERT INTO resource_question_replies(question_id,author_id,body,is_hidden) VALUES(1,2,'Historical answer',false),(1,1,'Historical hidden reply',true);
INSERT INTO notifications(user_id,type,title,message,course_id,resource_id,question_id) VALUES(1,'reply','Discussion update','A discussion has an update.',1,1,1);
INSERT INTO media_progress(user_id,resource_file_id,first_started_at,last_position_seconds,max_position_seconds,duration_seconds,last_watched_at,completed_at) VALUES
 (1,2,'2026-08-01T00:00:00.123456Z',40,98,100,'2026-08-01T01:00:00.123456Z','2026-08-01T00:59:00.123456Z');
INSERT INTO resource_knowledge_documents(id,resource_file_id,status,extractor_version,character_count,chunk_count,content_hash,extracted_at) VALUES
 (1,1,'ready','text-v1',31,1,repeat('a',64),'2026-08-01T00:00:00.123456Z');
INSERT INTO resource_knowledge_chunks(knowledge_document_id,chunk_index,text,source_locator) VALUES(1,0,'Historical algorithms knowledge','Paragraph 1');
INSERT INTO assistant_exchanges(user_id,question,response) VALUES(1,'Historical question',
 '{"response_type":"search_results","answer":"Original safe snapshot","sources":[{"resource_id":1,"title":"Original resource title","url":"/resources/1"}],"facts":[],"follow_ups":[],"provider_used":false}');
INSERT INTO user_sessions(id,user_id,created_at,last_seen_at,expires_at,device_label,auth_method,remember_me) VALUES
 ('00000000-0000-4000-8000-000000000001',1,now(),now(),now()+interval '8 hours','Historical browser','password',false),
 ('00000000-0000-4000-8000-000000000002',2,now(),now(),now()+interval '8 hours','Historical Google browser','google',true);
INSERT INTO refresh_credentials(token_hash,session_id,created_at) VALUES(repeat('b',64),'00000000-0000-4000-8000-000000000001',now());
INSERT INTO account_tokens(token_hash,user_id,purpose,email,created_at,expires_at) VALUES(repeat('c',64),6,'verify_email','unverified@example.edu',now(),now()+interval '1 hour');
INSERT INTO external_identities(user_id,provider,subject) VALUES(2,'google','historical-google-subject');
INSERT INTO oauth_attempts(state_hash,user_id,session_id,expires_at) VALUES(repeat('d',64),2,'00000000-0000-4000-8000-000000000002',now()+interval '10 minutes');
INSERT INTO lecturer_access_requests(user_id,reason,status,reviewer_id,reviewed_at,review_reason) VALUES
 (1,'Historical cancelled request','cancelled',NULL,NULL,NULL),
 (1,'Historical rejected request','rejected',3,'2026-08-01T00:00:00.123456Z','Historical review'),
 (1,'Current pending request','pending',NULL,NULL,NULL),
 (2,'Historical approved request','approved',3,'2026-08-01T00:00:00.123456Z','Historical approval');
