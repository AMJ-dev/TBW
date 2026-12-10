import { useContext } from "react";
import moment from "moment";
import UserContext from "@/lib/userContext";
import { api_url } from "@/lib/constants";
import { toast } from "sonner";


export const check_login = ()=>{
	const { auth } = useContext(UserContext);
	return new Promise((resolve, reject)=>{
		if (auth) resolve(true);
        else reject()
	})
}
export const get_token = ()=>{
    const remember = localStorage.getItem("remember");
    const token = remember === "1" 
        ? localStorage.getItem("token")
        : sessionStorage.getItem("token");
    
    return token;
}
export const copy_text = (text:string)=>{
    navigator.clipboard.writeText(text);
    toast.success("Text copied to clipboard");
}
export const resolveSrc = (s: string) => {
    const ASSET_BASE = (api_url as string)?.replace(/\/+$/, "") || "";
    if (!s) return s;
    if (/^(?:https?:|blob:|data:)/i.test(s)) return s;
    if (s.startsWith("/")) return `${ASSET_BASE}${s}`;
    return ASSET_BASE ? `${ASSET_BASE}/${s}` : `/${s}`;
};
export function truncate_string (string:string){   
    const max_length = 70;
    return string.length > max_length ? `${string.substring(0, max_length)}…`: string
}
export function str_to_url(str: string): string {
    return str.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export const is_numeric = (num:any) => (typeof(num) === 'number' || typeof(num) === "string" && num.trim() !== '');

const CURRENCY_LOCALES: Record<string, string> = {NGN: "en-NG", USD: "en-US", EUR: "de-DE", GBP: "en-GB"};

export const format_currency = (amount: number | string | null | undefined, currency: string | null | undefined = "NGN"): string => {
    if (amount === null || amount === undefined || String(amount).trim() === "") return "—";

    const num = typeof amount === "string" ? Number(amount) : amount;
    if (!Number.isFinite(num)) return "—";

    const code = currency?currency.toUpperCase(): "NGN";
    const locale = CURRENCY_LOCALES[code] ?? "en-NG";

    return new Intl.NumberFormat(locale, {style: "currency", currency: code, }).format(num);
};

export const format_number = (x:number) => x.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export const readable_date = (date:string) => isEmpty(date) ? "" : moment(Date.parse(date)).format("MMMM Do, YYYY")

export const readable_time = (time: string) => !time ? "" : moment(time, "HH:mm").format("hh:mm a");

export const readable_datetime = (date:string) => {
    const date_time = isEmpty(date) ? "" : moment(Date.parse(date)).format("MMMM Do, YYYY hh:mm a")
    return date_time
}

export const isEmpty = (str:any) => {
    str = String(str)
    return typeof str == undefined || str === "undefined" || !str || str.length === 0 || str === "" || !/[^\s]/.test(str) || /^\s*$/.test(str) || str.replace(/\s/g, "") === "" ? true : false
}

export function short_numbers(num: number): string {
    if (num >= 1_000_000_000) {
        return (num / 1_000_000_000)
            .toFixed(1)
            .replace('.0', '') + 'B';
    }

    if (num >= 1_000_000) {
        return (num / 1_000_000)
            .toFixed(1)
            .replace('.0', '') + 'M';
    }

    if (num >= 1_000) {
        return (num / 1_000)
            .toFixed(1)
            .replace('.0', '') + 'k';
    }

    return num.toString();
}
export const statusLabel = (status?: string | null): string => {
    if (!status) return "Unknown";
    return status
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2") 
        .replace(/[_-]+/g, " ")                
        .toLowerCase()                         
        .replace(/\b\w/g, (value) => value.toUpperCase()); 
};
export const generate_tx_ref = (user_id?: string | number): string => {
    const random_hash = Array.from(crypto.getRandomValues(new Uint8Array(16)))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
    const owner = String(user_id ?? "ORG").replace(/[^a-z0-9]/gi, "").slice(-6).toUpperCase() || "ORG";
    return `TRN-${Date.now().toString(36)}-${random_hash.slice(0, 12)}-${owner}`;
};
