-- wh_demo_reset: the "Galmee Wholesale Demo" business gets a loader for its scripted demo state and a reset
-- (W4_GROWTH build step 10; the 5-minute demo in section 1.3).
--
-- wh_load_demo_data(): fills an EMPTY demo business: 60 items with opening stock and a wholesale price, 25 shops,
-- 45 credit sales and 18 repayments spread over the last ~4 months, so that:
--   * the total owed band reads 212,400 birr,
--   * the ageing board has debts in all three buckets (0-30, 31-60, 60+ days),
--   * "Lensa General Shop" has a full statement (5 credit sales, 3 repayments, oldest paid first),
--   * "Yared Kiosk" is above its credit limit (the limit block can be shown), 3 shops are fully paid,
--   * one shop ("Dawit Shop") promised to pay today (top of the collection list),
--   * 4 shops buy at the wholesale price, and some shops get their SMS in Afaan Oromo or English.
-- Every day is relative to today (Addis Ababa), so the board looks the same on any demo day.
-- Stock and money go through the core RPCs (receive_stock, record_sale, record_repayment); only their timestamps are
-- moved back afterwards, inside the demo business, so the ageing is real.
--
-- wh_demo_reset(): removes every row of the demo business that the app or the loader wrote and loads it again.
-- Safe to run any number of times (same totals, same buckets). Staff accounts, the business itself, its settings,
-- receipt counters' series names, its Telegram owner/staff links and the notifications history stay.
--
-- Guards for both: signed in, owner, and the business is named exactly 'Galmee Wholesale Demo' with vertical
-- wholesale; any other business raises not_demo_tenant before anything is touched. The loader also refuses a
-- business that already has items (demo_not_empty). Every statement is filtered on that one tenant id.
-- If a row of another product ever points at a demo customer, item or payment (it should not), the delete fails and
-- the whole call rolls back: nothing half-done.
-- All names are made up; phone numbers use the unassigned 0900 000 2xx range.
--
-- House pattern: SECURITY DEFINER bodies in private (core tables have no delete/update grant for app users), thin
-- SECURITY INVOKER wrappers with the same names in public.

create or replace function private.wh_demo_guard()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.current_tenant();
begin
  if v_tenant is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if (select private.current_app_role()) is distinct from 'owner'::public.user_role then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  if not exists (select 1 from public.tenants t
                 where t.id = v_tenant and t.name = 'Galmee Wholesale Demo' and t.vertical = 'wholesale') then
    raise exception 'not_demo_tenant' using errcode = '42501';
  end if;
  return v_tenant;
end;
$$;

create or replace function private.wh_load_demo_data()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.wh_demo_guard();
  v_today date := (now() at time zone 'Africa/Addis_Ababa')::date;
  v_items uuid[] := '{}';
  v_customers uuid[] := '{}';
  v_id uuid;
  v_ts timestamptz;
  v_lines jsonb;
  v_owed numeric;
  r jsonb;
  l jsonb;
  d constant jsonb := $demo$
{
  "items": [
    ["Sugar 50 kg sack", "ስኳር 50 ኪ.ግ", "Sukkaara kg 50", "Sugar and flour", "sack", 6500, 6150, 10, 69],
    ["Sugar 25 kg sack", "ስኳር 25 ኪ.ግ", "Sukkaara kg 25", "Sugar and flour", "sack", 3300, 3120, 10, 44],
    ["Wheat flour 50 kg sack", "የስንዴ ዱቄት 50 ኪ.ግ", "Daakuu qamadii kg 50", "Sugar and flour", "sack", 4200, 3950, 10, 56],
    ["Wheat flour 25 kg sack", "የስንዴ ዱቄት 25 ኪ.ግ", "Daakuu qamadii kg 25", "Sugar and flour", "sack", 2150, 2020, 10, 42],
    ["Teff flour 25 kg sack", "የጤፍ ዱቄት 25 ኪ.ግ", "Daakuu xaafii kg 25", "Sugar and flour", "sack", 3900, 3650, 5, 20],
    ["Cooking oil 20 L jerrycan", "የምግብ ዘይት 20 ሊ", "Zayita nyaataa L 20", "Oil", "jerrycan", 4800, 4520, 10, 71],
    ["Cooking oil 5 L jerrycan", "የምግብ ዘይት 5 ሊ", "Zayita nyaataa L 5", "Oil", "jerrycan", 1250, 1170, 12, 70],
    ["Cooking oil 3 L bottle", "የምግብ ዘይት 3 ሊ", "Zayita nyaataa L 3", "Oil", "bottle", 780, 730, 12, 51],
    ["Palm oil 18 L tin", "የፓልም ዘይት 18 ሊ", "Zayita paalmii L 18", "Oil", "tin", 3900, 3680, 5, 20],
    ["Rice 25 kg sack", "ሩዝ 25 ኪ.ግ", "Ruuzii kg 25", "Grains", "sack", 3400, 3180, 8, 33],
    ["Rice 5 kg bag", "ሩዝ 5 ኪ.ግ", "Ruuzii kg 5", "Grains", "bag", 720, 675, 12, 43],
    ["Red lentils 25 kg sack", "ምስር 25 ኪ.ግ", "Misira kg 25", "Grains", "sack", 3600, 3380, 5, 20],
    ["Split peas 25 kg sack", "ክክ 25 ኪ.ግ", "Atara caccabsame kg 25", "Grains", "sack", 2900, 2720, 5, 21],
    ["Chickpeas 25 kg sack", "ሽምብራ 25 ኪ.ግ", "Shimbira kg 25", "Grains", "sack", 2700, 2530, 5, 21],
    ["Maize 50 kg sack", "በቆሎ 50 ኪ.ግ", "Boqqolloo kg 50", "Grains", "sack", 2400, 2240, 5, 25],
    ["Pasta carton (20 x 500 g)", "ፓስታ ካርቶን (20 x 500 ግ)", "Paastaa kaartoonii (20 x 500 g)", "Pasta", "carton", 1300, 1215, 10, 55],
    ["Macaroni carton (20 x 500 g)", "መኮሮኒ ካርቶን (20 x 500 ግ)", "Makaroonii kaartoonii (20 x 500 g)", "Pasta", "carton", 1350, 1260, 10, 43],
    ["Spaghetti carton (20 x 500 g)", "ስፓጌቲ ካርቶን (20 x 500 ግ)", "Ispageetii kaartoonii (20 x 500 g)", "Pasta", "carton", 1320, 1235, 10, 47],
    ["Biscuits carton (48 packs)", "ብስኩት ካርቶን (48)", "Buskuutii kaartoonii (48)", "Snacks", "carton", 960, 890, 8, 46],
    ["Iodised salt 25 kg sack", "አዮዲን ያለው ጨው 25 ኪ.ግ", "Soogidda ayodiinii kg 25", "Salt and spices", "sack", 650, 590, 10, 45],
    ["Iodised salt 1 kg pack (x20)", "ጨው 1 ኪ.ግ (x20)", "Soogidda kg 1 (x20)", "Salt and spices", "bundle", 620, 570, 8, 33],
    ["Berbere 1 kg pack", "በርበሬ 1 ኪ.ግ", "Barbaree kg 1", "Salt and spices", "pack", 480, 430, 10, 41],
    ["Shiro powder 1 kg pack", "ሽሮ 1 ኪ.ግ", "Shiroo kg 1", "Salt and spices", "pack", 260, 232, 10, 58],
    ["Black tea leaves 1 kg", "ሻይ ቅጠል 1 ኪ.ግ", "Baala shaayii kg 1", "Drinks", "pack", 520, 470, 10, 48],
    ["Tea bags carton (24 x 25)", "የሻይ ከረጢት ካርቶን", "Kaartoonii shaayii (24 x 25)", "Drinks", "carton", 1150, 1060, 5, 23],
    ["Roasted coffee 1 kg", "የተቆላ ቡና 1 ኪ.ግ", "Buna akaawame kg 1", "Drinks", "pack", 980, 900, 8, 30],
    ["Green coffee 10 kg bag", "ጥሬ ቡና 10 ኪ.ግ", "Buna dheedhii kg 10", "Drinks", "bag", 7200, 6800, 3, 14],
    ["Bottled water crate (12 x 1.5 L)", "የታሸገ ውሃ (12 x 1.5 ሊ)", "Bishaan qabame (12 x L 1.5)", "Drinks", "crate", 360, 320, 10, 64],
    ["Soft drink crate (24 x 300 ml)", "ለስላሳ መጠጥ (24)", "Dhugaatii laafaa (24)", "Drinks", "crate", 720, 660, 10, 40],
    ["Powdered milk 400 g tin (x12)", "የዱቄት ወተት (x12)", "Aannan daakuu (x12)", "Dairy", "carton", 2880, 2700, 4, 15],
    ["Laundry soap bar carton (50)", "የልብስ ሳሙና ካርቶን (50)", "Saamunaa uffataa kaartoonii (50)", "Soap and cleaning", "carton", 1800, 1680, 8, 44],
    ["Bath soap carton (72)", "የገላ ሳሙና ካርቶን (72)", "Saamunaa qaamaa kaartoonii (72)", "Soap and cleaning", "carton", 2350, 2190, 6, 31],
    ["Detergent powder 5 kg bag", "ኦሞ 5 ኪ.ግ", "Saamunaa daakuu kg 5", "Soap and cleaning", "bag", 860, 800, 8, 30],
    ["Detergent powder sachets (x144)", "ኦሞ ትንሽ (x144)", "Saamunaa daakuu xixiqqaa (x144)", "Soap and cleaning", "carton", 1580, 1470, 6, 25],
    ["Bleach 1 L bottles (x12)", "በረኪና 1 ሊ (x12)", "Bilchiinsa L 1 (x12)", "Soap and cleaning", "carton", 780, 720, 5, 20],
    ["Dish soap 500 ml (x24)", "የእቃ ሳሙና (x24)", "Saamunaa meeshaa (x24)", "Soap and cleaning", "carton", 1440, 1340, 5, 23],
    ["Toilet paper pack (x48)", "የሽንት ቤት ወረቀት (x48)", "Waraqaa mana fincaanii (x48)", "Household", "bale", 1100, 1020, 6, 30],
    ["Matches carton (x10 packs)", "ክብሪት ካርቶን", "Kibriitii kaartoonii", "Household", "carton", 420, 385, 8, 44],
    ["Candles box (x60)", "ሻማ ሳጥን (x60)", "Shaamaa saanduqa (x60)", "Household", "box", 540, 495, 5, 25],
    ["Batteries AA (x40)", "ባትሪ AA (x40)", "Baatirii AA (x40)", "Household", "box", 880, 810, 4, 22],
    ["Kerosene 20 L jerrycan", "ነጭ ጋዝ 20 ሊ", "Gaazii adii L 20", "Fuel", "jerrycan", 2100, 1980, 4, 19],
    ["Charcoal 25 kg sack", "ከሰል 25 ኪ.ግ", "Cilee kg 25", "Fuel", "sack", 650, 590, 5, 25],
    ["Tomato paste 400 g tins (x24)", "የቲማቲም ድልህ (x24)", "Diliihii timaatimii (x24)", "Tins", "carton", 1680, 1560, 6, 30],
    ["Sardines tins (x50)", "ሰርዲን (x50)", "Sardiinii (x50)", "Tins", "carton", 2750, 2560, 4, 19],
    ["Margarine 500 g tubs (x12)", "ማርጋሪን (x12)", "Margariinii (x12)", "Dairy", "carton", 1560, 1450, 5, 23],
    ["Yeast 500 g packs (x20)", "እርሾ (x20)", "Ilbiisa (x20)", "Baking", "carton", 2200, 2050, 3, 12],
    ["Baking powder tins (x24)", "ቤኪንግ ፓውደር (x24)", "Paawudarii bilcheessaa (x24)", "Baking", "carton", 960, 880, 3, 12],
    ["Lollipops jar (x100)", "ሎሊፖፕ (x100)", "Loliipoopii (x100)", "Snacks", "jar", 350, 315, 6, 37],
    ["Chewing gum box (x100)", "ማስቲካ (x100)", "Mastiikaa (x100)", "Snacks", "box", 300, 270, 6, 30],
    ["Peanuts 10 kg bag", "ለውዝ 10 ኪ.ግ", "Lawuzii kg 10", "Snacks", "bag", 1650, 1530, 4, 15],
    ["Exercise books carton (x100)", "ደብተር ካርቶን (x100)", "Galmee barataa (x100)", "Stationery", "carton", 2300, 2150, 3, 21],
    ["Ballpoint pens box (x50)", "እስክሪብቶ (x50)", "Qalama (x50)", "Stationery", "box", 400, 360, 4, 26],
    ["Sanitary pads carton (x48)", "የንፅህና መጠበቂያ (x48)", "Huccuu qulqullinaa (x48)", "Personal care", "carton", 2160, 2010, 4, 15],
    ["Baby diapers bale (x4 packs)", "የህፃናት ዳይፐር (x4)", "Daaypara daa'immanii (x4)", "Personal care", "bale", 2600, 2430, 3, 12],
    ["Petroleum jelly tubs (x24)", "ቫዝሊን (x24)", "Vaaziliinii (x24)", "Personal care", "carton", 1320, 1220, 4, 15],
    ["Toothpaste tubes (x36)", "የጥርስ ሳሙና (x36)", "Saamunaa ilkaanii (x36)", "Personal care", "carton", 1980, 1840, 4, 17],
    ["Plastic bags bundle (x1000)", "ፌስታል (x1000)", "Kilaastikii (x1000)", "Packaging", "bundle", 900, 830, 5, 27],
    ["Jerrycan 20 L empty (x10)", "ባዶ ጀሪካን 20 ሊ (x10)", "Jeerikaanii duwwaa L 20 (x10)", "Packaging", "bundle", 1500, 1390, 2, 12],
    ["Lentils 1 kg packs (x20)", "ምስር 1 ኪ.ግ (x20)", "Misira kg 1 (x20)", "Grains", "bundle", 3100, 2900, 4, 19],
    ["Noodles carton (x40)", "ኑድል ካርቶን (x40)", "Nuudilii kaartoonii (x40)", "Pasta", "carton", 880, 815, 6, 32]
  ],
  "customers": [
    ["Lensa General Shop", 201, 60000, true, "om"],
    ["Hawi Mini Market", 202, 40000, true, "am"],
    ["Abdi Kiosk", 203, 15000, false, "om"],
    ["Selam Shop", 204, 25000, false, "am"],
    ["Bontu Suuqii", 205, 20000, false, "om"],
    ["Meron Grocery", 206, 30000, false, "am"],
    ["Kedir Shop", 207, 20000, false, "am"],
    ["Tigist Kiosk", 208, 10000, false, "am"],
    ["Chaltu Mini Market", 209, 35000, true, "om"],
    ["Dawit Shop", 210, 25000, false, "en"],
    ["Hana Grocery", 211, 20000, false, "am"],
    ["Gemechu Suuqii", 212, 15000, false, "om"],
    ["Yared Kiosk", 213, 8000, false, "am"],
    ["Sifan Shop", 214, 20000, false, "om"],
    ["Mekdes Grocery", 215, 25000, false, "am"],
    ["Tolosa Shop", 216, 30000, true, "om"],
    ["Rahel Kiosk", 217, 10000, false, "am"],
    ["Biruk Mini Market", 218, 30000, false, "am"],
    ["Ayantu Shop", 219, 15000, false, "om"],
    ["Netsanet Grocery", 220, 20000, false, "am"],
    ["Jemal Shop", 221, 15000, false, "am"],
    ["Lalise Kiosk", 222, 8000, false, "om"],
    ["Samuel Shop", 223, 20000, false, "en"],
    ["Kidist Grocery", 224, 25000, false, "am"],
    ["Obsa Suuqii", 225, 12000, false, "om"]
  ],
  "sales": [
    [0, 108, [[0, 3], [5, 2]], 5000, 30],
    [0, 74, [[2, 4], [15, 3]], 0, 30],
    [0, 41, [[0, 2], [30, 2], [19, 5]], 2000, 30],
    [0, 9, [[5, 3], [22, 6], [23, 4]], 0, 30],
    [0, 2, [[6, 4]], 0, 14],
    [1, 12, [[18, 3], [56, 2]], 1000, 14],
    [2, 21, [[1, 2]], 0, 14],
    [2, 10, [[3, 1]], 0, 14],
    [3, 4, [[47, 4]], 0, 14],
    [3, 9, [[17, 3]], 0, 14],
    [4, 5, [[0, 3]], 1000, 14],
    [4, 2, [[7, 1]], 0, 14],
    [5, 26, [[26, 1]], 0, 14],
    [6, 19, [[50, 1]], 1000, 14],
    [7, 13, [[35, 1], [37, 1]], 0, 14],
    [7, 8, [[20, 1]], 0, 14],
    [8, 15, [[27, 1]], 0, 14],
    [8, 7, [[16, 2]], 0, 14],
    [9, 46, [[15, 2], [26, 3], [44, 3]], 1000, 14],
    [9, 13, [[30, 2], [47, 2], [59, 2]], 0, 14],
    [10, 35, [[6, 3]], 1000, 14],
    [10, 19, [[42, 1]], 0, 14],
    [11, 35, [[5, 1], [9, 1]], 1000, 14],
    [11, 8, [[27, 1], [37, 3]], 0, 14],
    [12, 33, [[24, 1], [40, 3], [50, 4]], 1000, 14],
    [12, 9, [[40, 1]], 0, 14],
    [13, 52, [[27, 2], [58, 4], [47, 1]], 1000, 14],
    [13, 18, [[57, 2]], 0, 14],
    [14, 36, [[43, 4], [50, 4]], 1000, 14],
    [14, 5, [[3, 1], [21, 1], [39, 2]], 0, 14],
    [15, 48, [[13, 1], [1, 2]], 1000, 14],
    [15, 16, [[17, 4]], 0, 14],
    [16, 109, [[42, 3], [16, 1]], 0, 14],
    [17, 96, [[24, 2], [7, 2], [10, 3]], 1000, 14],
    [17, 42, [[20, 2]], 0, 14],
    [18, 71, [[51, 4]], 1000, 14],
    [19, 95, [[51, 2], [12, 1], [6, 2]], 0, 14],
    [19, 50, [[2, 2], [0, 1], [9, 2]], 0, 14],
    [20, 65, [[5, 4], [22, 2]], 0, 14],
    [20, 54, [[18, 3]], 0, 14],
    [21, 114, [[5, 1]], 0, 14],
    [21, 43, [[55, 2]], 0, 14],
    [22, 60, [[23, 4]], 0, 14],
    [23, 56, [[6, 1]], 0, 14],
    [24, 31, [[31, 1], [35, 2], [42, 1]], 0, 14]
  ],
  "repayments": [
    [0, 95, 10000, "cash"],
    [0, 60, 12000, "telebirr"],
    [0, 22, 8000, "cash"],
    [11, 21, 3000, "cbe_birr"],
    [12, 21, 1000, "cbe_birr"],
    [14, 21, 2000, "cbe_birr"],
    [22, 47, 2080, "cash"],
    [23, 47, 1250, "cash"],
    [24, 22, 6910, "cash"],
    [9, 11, 15000, "telebirr"],
    [19, 46, 12500, "bank"],
    [20, 49, 10000, "bank"],
    [14, 3, 9500, "cash"],
    [4, 1, 8500, "cash"],
    [12, 2, 7500, "telebirr"],
    [13, 5, 6500, "telebirr"],
    [15, 10, 6000, "cash"],
    [21, 32, 2990, "cash"]
  ]
}
$demo$;
begin
  if exists (select 1 from public.items i where i.tenant_id = v_tenant) then
    raise exception 'demo_not_empty' using errcode = '55000';
  end if;

  -- items: [name_en, name_am, name_om, category, unit, price, cost, reorder_level, opening qty]
  for r in select value from jsonb_array_elements(d->'items') loop
    insert into public.items (tenant_id, sku, name_en, name_am, name_om, category, unit, price, cost, reorder_level)
    values (v_tenant, 'WH-' || lpad((cardinality(v_items) + 1)::text, 3, '0'), r->>0, r->>1, r->>2, r->>3, r->>4,
            (r->>5)::numeric, (r->>6)::numeric, (r->>7)::numeric)
    returning id into v_id;
    v_items := v_items || v_id;
    insert into public.wh_item_prices (item_id, tenant_id, wholesale_price)
    values (v_id, v_tenant, round((r->>5)::numeric * 0.96 / 10) * 10);
    v_id := public.receive_stock(v_id, (r->>8)::numeric, (r->>6)::numeric, 'OPENING', null);
    v_ts := ((v_today - 120) + time '08:00') at time zone 'Africa/Addis_Ababa';
    update public.stock_batches set received_at = v_ts where id = v_id and tenant_id = v_tenant;
    update public.stock_movements set created_at = v_ts where batch_id = v_id and tenant_id = v_tenant;
  end loop;

  -- shops: [name, phone suffix, credit limit, buys at wholesale price, SMS language]
  for r in select value from jsonb_array_elements(d->'customers') loop
    insert into public.customers (tenant_id, name, phone, credit_limit, created_at)
    values (v_tenant, r->>0, '0900000' || (r->>1), (r->>2)::numeric,
            ((v_today - 125) + time '09:00') at time zone 'Africa/Addis_Ababa')
    returning id into v_id;
    v_customers := v_customers || v_id;
    if (r->>3)::boolean then
      insert into public.wh_wholesale_customers (customer_id, tenant_id) values (v_id, v_tenant);
    end if;
    if r->>4 <> 'am' then
      insert into public.wh_customer_sms (customer_id, tenant_id, lang) values (v_id, v_tenant, r->>4);
    end if;
  end loop;

  -- credit sales: [shop, days ago, [[item, qty], ...], paid now, days until due]
  for r in select value from jsonb_array_elements(d->'sales') loop
    select jsonb_agg(jsonb_build_object('item_id', v_items[(x->>0)::int + 1], 'qty', (x->>1)::numeric))
      into v_lines from jsonb_array_elements(r->2) x;
    v_ts := ((v_today - (r->>1)::int) + time '10:30') at time zone 'Africa/Addis_Ababa';
    v_id := public.record_sale(v_lines, v_customers[(r->>0)::int + 1], (r->>3)::numeric, 'cash'::public.pay_method,
                               null, v_today - (r->>1)::int + (r->>4)::int);
    update public.sales set created_at = v_ts where id = v_id and tenant_id = v_tenant;
    update public.credit_ledger set created_at = v_ts where ref_table = 'sales' and ref_id = v_id and tenant_id = v_tenant;
    update public.payments set created_at = v_ts where ref_table = 'sales' and ref_id = v_id and tenant_id = v_tenant;
    update public.stock_movements set created_at = v_ts where ref_table = 'sales' and ref_id = v_id and tenant_id = v_tenant;
  end loop;

  -- repayments: [shop, days ago, amount, method]
  for r in select value from jsonb_array_elements(d->'repayments') loop
    v_ts := ((v_today - (r->>1)::int) + time '16:00') at time zone 'Africa/Addis_Ababa';
    v_id := public.record_repayment(v_customers[(r->>0)::int + 1], (r->>2)::numeric, (r->>3)::public.pay_method, null, null);
    update public.payments set created_at = v_ts where id = v_id and tenant_id = v_tenant;
    update public.credit_ledger set created_at = v_ts where ref_table = 'payments' and ref_id = v_id and tenant_id = v_tenant;
  end loop;

  -- "Dawit Shop" promised this morning to pay 5,000 birr today.
  v_id := v_customers[10];
  select coalesce(sum(case when c.type = 'debt' then c.amount else -c.amount end), 0) into v_owed
    from public.credit_ledger c where c.tenant_id = v_tenant and c.customer_id = v_id;
  insert into public.wh_payment_promises (tenant_id, customer_id, promised_on, amount, owed_at_promise, created_at)
  values (v_tenant, v_id, v_today, 5000, v_owed, ((v_today) + time '08:15') at time zone 'Africa/Addis_Ababa');

  return (select count(*)::int from public.credit_ledger c where c.tenant_id = v_tenant);
end;
$$;

create or replace function private.wh_demo_reset()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.wh_demo_guard();
begin
  -- wholesale rows, leaves first
  delete from public.wh_payment_promises where tenant_id = v_tenant;
  -- tables from changes that may be applied before or after this one (decisions 15 and 16)
  if to_regclass('public.wh_receipt_sends') is not null then
    execute 'delete from public.wh_receipt_sends where tenant_id = $1' using v_tenant;
  end if;
  if to_regclass('public.wh_opening_balances') is not null then
    execute 'delete from public.wh_opening_balances where tenant_id = $1' using v_tenant;
  end if;
  delete from public.wh_credit_overrides where tenant_id = v_tenant;
  delete from public.wh_receipts where tenant_id = v_tenant;
  update public.wh_receipt_counters set next_no = 1 where tenant_id = v_tenant;
  delete from public.wh_customer_grade_cache where tenant_id = v_tenant;
  delete from private.wh_weekly_sms_sends where tenant_id = v_tenant;
  delete from public.wh_customer_sms where tenant_id = v_tenant;
  delete from public.wh_wholesale_customers where tenant_id = v_tenant;
  delete from public.wh_item_prices where tenant_id = v_tenant;
  -- core rows of the demo business
  delete from public.payment_events where tenant_id = v_tenant;
  delete from public.credit_ledger where tenant_id = v_tenant;
  delete from public.payments where tenant_id = v_tenant;
  delete from public.stock_movements where tenant_id = v_tenant;
  delete from public.sale_lines where tenant_id = v_tenant;
  delete from public.sales where tenant_id = v_tenant;
  delete from public.stock_batches where tenant_id = v_tenant;
  delete from public.bot_link_codes where tenant_id = v_tenant and customer_id is not null;
  delete from public.bot_links where tenant_id = v_tenant and customer_id is not null;
  delete from public.customers where tenant_id = v_tenant;
  delete from public.items where tenant_id = v_tenant;

  return private.wh_load_demo_data();
end;
$$;

create or replace function public.wh_load_demo_data()
returns integer
language sql
security invoker
set search_path = ''
as $$ select private.wh_load_demo_data() $$;

create or replace function public.wh_demo_reset()
returns integer
language sql
security invoker
set search_path = ''
as $$ select private.wh_demo_reset() $$;

revoke all on function private.wh_demo_guard() from public, anon;
revoke all on function private.wh_load_demo_data() from public, anon;
revoke all on function private.wh_demo_reset() from public, anon;
grant execute on function private.wh_demo_guard() to authenticated;
grant execute on function private.wh_load_demo_data() to authenticated;
grant execute on function private.wh_demo_reset() to authenticated;
revoke all on function public.wh_load_demo_data() from public, anon;
revoke all on function public.wh_demo_reset() from public, anon;
grant execute on function public.wh_load_demo_data() to authenticated;
grant execute on function public.wh_demo_reset() to authenticated;

comment on function public.wh_load_demo_data() is
  'Galmee Wholesale: loads the scripted demo state into the empty "Galmee Wholesale Demo" business. Owner only; refuses any other business.';
comment on function public.wh_demo_reset() is
  'Galmee Wholesale: removes every row of the "Galmee Wholesale Demo" business and loads the demo data again. Owner only; refuses any other business.';
