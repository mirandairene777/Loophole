import { createClient } from "@/utils/supabase/server";
import { demos } from "@/lib/demo";
import { isConfigured } from "@/utils/supabase/config";

export async function GET() {
  const samples = demos.map(({id,title,tech_stack,creator}) => ({id,title,tech_stack,creator:creator?.full_name}));
  if (!isConfigured) return Response.json({systems:samples,builders:[]});
  const client = await createClient();
  const [systems,builders] = await Promise.all([
    client.from("systems").select("id,title,tech_stack,user_id").eq("is_private",false).order("created_at",{ascending:false}).limit(500),
    client.from("profiles").select("id,username,full_name").not("username","is",null).limit(500),
  ]);
  const names = new Map(builders.data?.map(b => [b.id, (b.full_name ?? "")+" @"+b.username]));
  return Response.json({systems:[...(systems.data ?? []).map(s => ({...s,creator:names.get(s.user_id)})),...samples],builders:builders.data ?? []});
}
