-- Cover the tenant foreign key on the weekly SMS send log (performance advisor).
create index if not exists wh_weekly_sms_sends_tenant_idx on private.wh_weekly_sms_sends (tenant_id);
