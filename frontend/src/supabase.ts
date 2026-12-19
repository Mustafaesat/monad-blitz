import { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://emlbocpnciscfqdhlkay.supabase.co";
const supabaseAnonKey = "sb_publishable_rDfuTu-3ApUzvbUFRUwYuQ_iZfYylgi";

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
