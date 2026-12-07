import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import postgres from "postgres";

// Synthetic database only (rolled back). Never point this suite at hosted member data.
// Run against an EMPTY throwaway database: SHOP_SPECIAL_TEST_SOCKET=/path/to/socket [SHOP_SPECIAL_TEST_PORT=55432] bunx vitest run src/test/shop-special-member-account-db.test.ts
const SOCKET = process.env.SHOP_SPECIAL_TEST_SOCKET;
const PORT = Number(process.env.SHOP_SPECIAL_TEST_PORT || 55432);
const special = readFileSync("drizzle/migrations/0527_shop_dated_special_price.sql", "utf8");
const PRICE_FN = special.slice(0, special.indexOf("GRANT EXECUTE"));
const FIX = readFileSync("drizzle/migrations/0611_shop_special_on_member_account.sql", "utf8");

const CLUB = "00000000-0000-4000-8000-000000000001";
const SHOE = "00000000-0000-4000-8000-000000000002";
const WATER = "00000000-0000-4000-8000-000000000003";
const SCHEMA = `
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
CREATE FUNCTION is_club_admin(_user uuid, _club uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE TABLE bar_items(id uuid PRIMARY KEY, club_id uuid, price numeric, order_options jsonb);
CREATE TABLE bar_tab_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), club_id uuid, bar_item_id uuid, quantity int, unit_price numeric, total numeric, created_at timestamptz DEFAULT now());
`;

describe.skipIf(!SOCKET)("Shop special on a member account", () => {
  const charge = async (item: string, at: string, quantity = 1) => {
    const sql = postgres({ host: SOCKET, port: PORT, username: "postgres", database: "postgres", max: 1, onnotice: () => {} });
    let row: { unit_price: string; total: string } | undefined;
    try {
      await sql.begin(async (tx) => {
        await tx.unsafe(SCHEMA);
        await tx.unsafe(PRICE_FN);
        await tx.unsafe(FIX);
        await tx.unsafe(`CREATE TRIGGER a_enforce_bar_tab_pricing BEFORE INSERT OR UPDATE OF quantity, unit_price, total, bar_item_id ON bar_tab_entries FOR EACH ROW EXECUTE FUNCTION enforce_bar_tab_pricing()`);
        await tx.unsafe(`INSERT INTO bar_items VALUES ('${SHOE}','${CLUB}',2500,'{"special":{"price":1800,"until":"2026-12-07"}}'), ('${WATER}','${CLUB}',10,NULL)`);
        // The caller passes the regular price, as the tab-to-account step did.
        [row] = await tx.unsafe(`INSERT INTO bar_tab_entries(club_id,bar_item_id,quantity,unit_price,total,created_at) SELECT club_id,id,$2::int,price,price*$2::int,$3::timestamptz FROM bar_items WHERE id=$1 RETURNING unit_price,total`, [item, quantity, at]) as any;
        throw new Error("ROLLBACK_SYNTHETIC_TEST");
      }).catch((e) => { if (e.message !== "ROLLBACK_SYNTHETIC_TEST") throw e; });
    } finally { await sql.end(); }
    return { unit: Number(row!.unit_price), total: Number(row!.total) };
  };

  it("charges R1800, not R2500, on the member account while the special runs", async () => {
    expect(await charge(SHOE, "2026-12-07T14:10:45Z")).toEqual({ unit: 1800, total: 1800 });
  });
  it("covers the whole last day in Johannesburg and multiplies by quantity", async () => {
    expect(await charge(SHOE, "2026-12-07T21:59:59Z", 2)).toEqual({ unit: 1800, total: 3600 });
  });
  it("returns to R2500 once the special has ended", async () => {
    expect(await charge(SHOE, "2026-12-07T22:00:00Z")).toEqual({ unit: 2500, total: 2500 });
  });
  it("leaves items without a special at their regular price", async () => {
    expect(await charge(WATER, "2026-12-07T14:10:45Z")).toEqual({ unit: 10, total: 10 });
  });
});
