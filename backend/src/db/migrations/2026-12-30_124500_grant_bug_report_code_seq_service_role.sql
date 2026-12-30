-- @up
grant usage, select on sequence public.bug_report_code_seq to service_role;

-- @down
revoke usage, select on sequence public.bug_report_code_seq from service_role;
