-- @up
alter table public.job_queue drop constraint if exists job_queue_job_type_check;
alter table public.job_queue
  add constraint job_queue_job_type_check
  check (
    job_type in (
      'agent_run',
      'execute_approved_action',
      'send_email',
      'sync_gmail',
      'read_image',
      'scheduled_task_run',
      'sync_google_file',
      'bug_report_sync'
    )
  );

-- @down
delete from public.job_queue where job_type = 'sync_google_file';
alter table public.job_queue drop constraint if exists job_queue_job_type_check;
alter table public.job_queue
  add constraint job_queue_job_type_check
  check (
    job_type in (
      'agent_run',
      'execute_approved_action',
      'send_email',
      'sync_gmail',
      'read_image',
      'scheduled_task_run',
      'bug_report_sync'
    )
  );
