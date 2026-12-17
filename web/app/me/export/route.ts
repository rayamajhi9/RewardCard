import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// "Download my data": the signed-in customer's own data as a JSON file, built
// by export_my_data() at the moment they ask.
export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login?next=/me/account", request.url), { status: 303 });
  const { data, error } = await supabase.rpc("export_my_data");
  if (error) return new NextResponse(error.message, { status: 500 });
  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="rewardcard-my-data-${day}.json"`,
      "cache-control": "no-store",
    },
  });
}
