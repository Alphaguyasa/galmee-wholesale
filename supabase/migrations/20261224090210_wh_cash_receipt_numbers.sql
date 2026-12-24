-- A cash sale (a sale without a customer) gets a receipt number from the same gapless "WS-" series as a credit
-- sale. Only the condition on the customer goes; everything else is the function as it is live.
create or replace function private.wh_issue_receipt(p_kind text, p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid := private.core_require_tenant(); v_no text; v_table text; v_series text;
begin
  if p_kind = 'sale' then
    v_table := 'sales'; v_series := 'ws';
    perform 1 from public.sales s where s.id = p_id and s.tenant_id = v_tenant;
  elsif p_kind = 'repayment' then
    v_table := 'payments'; v_series := 'wr';
    perform 1 from public.payments p
      where p.id = p_id and p.tenant_id = v_tenant and p.customer_id is not null and p.ref_table is null;
  else
    raise exception 'bad_kind' using errcode = '22023';
  end if;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended('wh_receipt:' || p_id::text, 0));
  -- Look the record up before drawing, so a second view never burns a number.
  select r.receipt_no into v_no from public.wh_receipts r where r.ref_table = v_table and r.ref_id = p_id;
  if v_no is not null then return v_no; end if;
  v_no := private.wh_next_receipt_no(v_series);
  insert into public.wh_receipts(ref_table, ref_id, tenant_id, receipt_no) values (v_table, p_id, v_tenant, v_no);
  return v_no;
end $$;
revoke all on function private.wh_issue_receipt(text, uuid) from public, anon;
grant execute on function private.wh_issue_receipt(text, uuid) to authenticated;
