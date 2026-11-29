import { supabase } from "../supabase";
import { localStore } from "./local";
import { supabaseStore } from "./supabase";

export const store = supabase ? supabaseStore(supabase) : localStore;
