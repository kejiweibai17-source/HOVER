"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import { Link } from "next-view-transitions";
import { AuthField } from "@/components/hover/AuthField";
import { TurnstileWidget } from "@/components/hover/TurnstileWidget";
import { trackEvent } from "@/lib/analytics";

export const dynamic = "force-dynamic";

/** GA4 註冊漏斗用欄位代號（不含任何使用者輸入值） */
type FieldKey = "name" | "phone" | "email" | "password" | "confirmPassword";
type FieldErrorType = "required" | "invalid_format" | "too_short" | "mismatch";

const FIELD_LABEL: Record<FieldKey, string> = {
  name: "姓名",
  phone: "手機號碼",
  email: "電子信箱",
  password: "密碼",
  confirmPassword: "確認密碼",
};

const TRACKED_FIELDS = new Set([
  "name",
  "phone",
  "email",
  "password",
  "confirmPassword",
  "birthday",
]);

function fieldErrorMessage(field: FieldKey, type: FieldErrorType): string {
  if (type === "required") return `請填寫${FIELD_LABEL[field]}`;
  if (field === "phone") return "手機號碼格式錯誤，請輸入 09 開頭共 10 碼";
  if (field === "email") return "Email 格式錯誤，例如 name@example.com";
  if (type === "too_short") return "密碼至少需要 8 碼";
  if (type === "mismatch") return "兩次輸入的密碼不一致";
  return `${FIELD_LABEL[field]}格式錯誤`;
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-1 text-[12px] text-[#c90000]">
      {message}
    </p>
  );
}

function setRefCookie(ref: string) {
  if (typeof window === "undefined") return;
  const v = (ref || "").trim();
  if (!v) return;
  const isHttps = window.location.protocol === "https:";
  document.cookie = `uf_ref=${encodeURIComponent(v)}; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax${isHttps ? "; Secure" : ""}`;
}

export default function RegisterPage() {
  const router = useRouter();
  const search = useSearchParams();
  const next = search.get("next") || "/account";
  const ref = search.get("ref") || "";

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [birthday, setBirthday] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");

  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<FieldKey, string>>
  >({});
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  // GA4 漏斗狀態
  const startedRef = useRef(false);
  const lastFieldRef = useRef("");
  const completedRef = useRef(false);
  const abandonSentRef = useRef(false);
  const filledCountRef = useRef(0);
  filledCountRef.current = [name, phone, email, password, confirmPassword, birthday]
    .filter((v) => String(v).trim() !== "").length;

  useEffect(() => {
    if (ref) setRefCookie(ref);
  }, [ref]);

  // 1. 進入註冊頁；離開時若已開始填寫但未完成 → 送出最後操作的欄位
  useEffect(() => {
    trackEvent("sign_up_view");
    const sendAbandon = () => {
      if (!startedRef.current || completedRef.current || abandonSentRef.current) {
        return;
      }
      abandonSentRef.current = true;
      trackEvent("sign_up_abandon", {
        last_field: lastFieldRef.current || "none",
        fields_filled: filledCountRef.current,
      });
    };
    window.addEventListener("pagehide", sendAbandon);
    return () => {
      window.removeEventListener("pagehide", sendAbandon);
      sendAbandon(); // 站內換頁（SPA）
    };
  }, []);

  // 2. 開始填寫、3. 最後操作的欄位
  const handleFieldFocus = (e: React.FocusEvent<HTMLFormElement>) => {
    const target = e.target as HTMLElement & { name?: string };
    const field = target.name || target.id || "";
    if (!TRACKED_FIELDS.has(field)) return;
    lastFieldRef.current = field;
    if (!startedRef.current) {
      startedRef.current = true;
      trackEvent("sign_up_start", { first_field: field });
    }
  };

  const clearFieldError = (field: FieldKey) =>
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));

  function validateFields(): Array<{ field: FieldKey; type: FieldErrorType }> {
    const out: Array<{ field: FieldKey; type: FieldErrorType }> = [];
    const phoneDigits = phone.replace(/[\s-]/g, "");
    const emailTrim = email.trim();
    if (!name.trim()) out.push({ field: "name", type: "required" });
    if (!phoneDigits) out.push({ field: "phone", type: "required" });
    else if (!/^09\d{8}$/.test(phoneDigits))
      out.push({ field: "phone", type: "invalid_format" });
    if (!emailTrim) out.push({ field: "email", type: "required" });
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim))
      out.push({ field: "email", type: "invalid_format" });
    if (!password) out.push({ field: "password", type: "required" });
    else if (password.length < 8)
      out.push({ field: "password", type: "too_short" });
    if (!confirmPassword) out.push({ field: "confirmPassword", type: "required" });
    else if (password && confirmPassword !== password)
      out.push({ field: "confirmPassword", type: "mismatch" });
    return out;
  }

  async function handleRegister(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (loading) return;
    setError("");

    // 5. 點擊註冊按鈕
    trackEvent("sign_up_submit", {
      last_field: lastFieldRef.current || "none",
      fields_filled: filledCountRef.current,
    });

    // 4. 各欄位未填寫／驗證錯誤（每個錯誤欄位各送一次）
    const invalid = validateFields();
    if (invalid.length) {
      const next: Partial<Record<FieldKey, string>> = {};
      for (const { field, type } of invalid) {
        next[field] = fieldErrorMessage(field, type);
        trackEvent("sign_up_validation_error", { field, error_type: type });
      }
      setFieldErrors(next);
      return;
    }
    setFieldErrors({});
    const trimmedName = name.trim();

    setLoading(true);
    try {
      if (ref) setRefCookie(ref);
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          name: trimmedName,
          password,
          birthday: birthday || undefined,
          phone,
          ref,
          turnstileToken,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        completedRef.current = true;
        trackEvent("sign_up", { method: "email" }); // GA4 建議事件名稱
        setSuccess(true);
      } else {
        // 6. 註冊失敗及原因（代碼，不含個資）
        trackEvent("sign_up_failed", {
          reason: String(data?.code || `http_${res.status}`),
          http_status: res.status,
        });
        setError(data?.message || "註冊失敗");
      }
    } catch {
      trackEvent("sign_up_failed", { reason: "network_error" });
      setError("註冊過程發生錯誤，請稍後再試。");
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return (
      <div className="flex min-h-[calc(100vh-var(--hover-header-height,116px))] items-center justify-center bg-hover-bg px-8">
        <div className="w-full max-w-[380px] text-center">
          <h2 className="mb-4 text-[22px] font-bold text-black">註冊成功!</h2>
          <p className="mb-8 text-[14px] leading-[1.8] text-[#555]">
            帳號已建立，我們已寄出一封信箱驗證信至：
            <br />
            <span className="font-medium text-[#2a514d]">{email}</span>
            <br />
            您現在即可登入購物；建議完成信箱驗證，以確保正常收到訂單與會員通知。
          </p>
          <button
            onClick={() => router.push(`/login?next=${encodeURIComponent(next)}`)}
            className="w-full bg-[#2a514d] py-3.5 text-[14px] font-semibold tracking-[0.08em] text-white hover:bg-[#1e3d3a]"
          >
            前往登入
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[calc(100vh-var(--hover-header-height,116px))]">
      <div className="relative hidden w-1/2 lg:block">
        <Image
          src="/images/hover/auth-register.jpg"
          alt="HOVER"
          fill
          className="object-cover object-center"
          priority
          sizes="50vw"
        />
      </div>

      <div className="flex w-full items-center justify-center bg-hover-bg px-8 py-16 lg:w-1/2 lg:px-16 xl:px-24">
        <div className="w-full max-w-[380px]">
          <div className="mb-10 flex gap-8 border-b border-[#ccc] pb-0">
            <Link
              href={`/login?next=${encodeURIComponent(next)}`}
              className="pb-3 text-[15px] text-[#aaa] hover:text-black transition-colors -mb-px border-b-2 border-transparent"
            >
              登入會員
            </Link>
            <button
              type="button"
              className="pb-3 text-[15px] font-bold text-black border-b-2 border-black -mb-px"
            >
              註冊會員
            </button>
          </div>

          {error && (
            <p className="mb-5 text-[13px] text-[#c90000]">{error}</p>
          )}

          <form
            onSubmit={handleRegister}
            onFocusCapture={handleFieldFocus}
            noValidate
            className="space-y-5"
          >
            <div>
              <AuthField
                label="姓名"
                type="text"
                name="name"
                value={name}
                onChange={(v) => {
                  setName(v);
                  clearFieldError("name");
                }}
                disabled={loading}
                required
                autoComplete="name"
              />
              <FieldError message={fieldErrors.name} />
            </div>
            <div>
              <AuthField
                label="手機號碼"
                type="tel"
                name="phone"
                value={phone}
                onChange={(v) => {
                  setPhone(v);
                  clearFieldError("phone");
                }}
                disabled={loading}
                required
                autoComplete="tel"
                inputMode="tel"
                maxLength={10}
              />
              <FieldError message={fieldErrors.phone} />
            </div>
            <div>
              <AuthField
                label="電子信箱"
                type="email"
                name="email"
                value={email}
                onChange={(v) => {
                  setEmail(v);
                  clearFieldError("email");
                }}
                disabled={loading}
                required
                autoComplete="email"
                inputMode="email"
              />
              <FieldError message={fieldErrors.email} />
            </div>
            <div>
              <AuthField
                label="密碼"
                type="password"
                name="password"
                value={password}
                onChange={(v) => {
                  setPassword(v);
                  clearFieldError("password");
                }}
                disabled={loading}
                required
                autoComplete="new-password"
              />
              <FieldError message={fieldErrors.password} />
            </div>
            <div>
              <AuthField
                label="確認密碼"
                type="password"
                name="confirmPassword"
                value={confirmPassword}
                onChange={(v) => {
                  setConfirmPassword(v);
                  clearFieldError("confirmPassword");
                }}
                disabled={loading}
                required
                autoComplete="new-password"
              />
              <FieldError message={fieldErrors.confirmPassword} />
            </div>
            <div>
              <AuthField
                label="生日（選填）"
                type="date"
                name="birthday"
                value={birthday}
                onChange={setBirthday}
                disabled={loading}
                autoComplete="bday"
              />
              <p className="mt-1.5 text-[12px] leading-[1.6] text-[#888]">
                可於會員中心後續補填，設定完成後不可自行修改。
              </p>
            </div>

            <TurnstileWidget
              onToken={setTurnstileToken}
              onExpire={() => setTurnstileToken("")}
            />

            <p className="text-[12px] leading-[1.7] text-[#c90000]">
              完成註冊即表示您同意 HOVER 的「
              <Link href="/terms" className="underline hover:opacity-70">
                服務條款
              </Link>
              」與「
              <Link href="/privacy" className="underline hover:opacity-70">
                隱私權保護
              </Link>
              」。
            </p>

            <button
              type="submit"
              disabled={loading}
              className="mt-2 w-full bg-[#2a514d] py-3.5 text-[14px] font-semibold tracking-[0.08em] text-white transition-colors hover:bg-[#1e3d3a] disabled:opacity-60"
            >
              {loading ? "註冊中..." : "註冊"}
            </button>
          </form>

          <p className="mt-8 text-center text-[13px] text-[#666]">
            已有會員帳號？{" "}
            <Link
              href={`/login?next=${encodeURIComponent(next)}`}
              className="font-semibold text-[#2a514d] underline underline-offset-2"
            >
              前往登入
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
