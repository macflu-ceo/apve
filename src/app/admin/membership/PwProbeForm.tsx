"use client";

import { useFormState, useFormStatus } from "react-dom";
import { probePassword, PW_PROBE_INIT } from "./actions";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded bg-gray-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
    >
      {pending ? "확인 중…" : "확인"}
    </button>
  );
}

export default function PwProbeForm() {
  const [state, action] = useFormState(probePassword, PW_PROBE_INIT);

  return (
    <div className="rounded-lg border bg-white p-5">
      <h2 className="text-base font-semibold">고도몰 비밀번호 저장 방식 확인</h2>
      <p className="mt-2 text-sm leading-relaxed text-gray-600">
        승인한 분께 비밀번호 설정 링크를 보내려면, 고도몰이 비밀번호를 어떤 방식으로 저장하는지 알아야 합니다.
        <b> 한 번만 확인하면 끝납니다.</b>
      </p>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-gray-600">
        <li>고도몰 관리자 &gt; 회원 리스트에서 아무 회원이나 하나 고릅니다 (테스트 계정 권장).</li>
        <li>그 회원의 비밀번호를 아무 값으로 바꿉니다.</li>
        <li>아래에 그 아이디와 방금 정한 비밀번호를 넣고 확인을 누릅니다.</li>
      </ol>
      <p className="mt-2 text-xs text-gray-500">
        넣으신 비밀번호는 맞춰보는 데만 쓰이고 저장하지 않습니다. 저장된 해시값도 돌려받지 않습니다.
      </p>

      <form action={action} className="mt-4 flex flex-wrap items-end gap-2">
        <label className="text-sm">
          <span className="mb-1 block text-xs text-gray-500">아이디</span>
          <input name="memId" className="w-44 rounded border px-3 py-2 text-sm" placeholder="ic001ws" />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs text-gray-500">방금 정한 비밀번호</span>
          <input
            name="pw"
            type="password"
            autoComplete="off"
            className="w-56 rounded border px-3 py-2 text-sm"
          />
        </label>
        <Submit />
      </form>

      {state.done && state.ok && (
        <div className="mt-4 rounded border border-green-300 bg-green-50 p-3 text-sm">
          <b>{state.algo}</b> 방식입니다. 길이 {state.storedLen}
          {state.storedHex ? " (16진수)" : ""}. 이제 비밀번호 설정 링크를 붙일 수 있습니다.
        </div>
      )}
      {state.done && !state.ok && (
        <div className="mt-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm">
          {state.message}
          {state.storedLen > 0 && (
            <div className="mt-1 text-xs text-gray-600">
              저장된 값은 {state.storedLen}자{state.storedHex ? ", 16진수" : ""}입니다.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
