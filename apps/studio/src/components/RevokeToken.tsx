import { revokeTokenAction } from "@/app/actions";
import { ConfirmButton } from "./ConfirmButton";

/** Revoke a personal token or a connected app, from someone's own list or the admin's (`owner`: whose it is). */
export function RevokeToken({ id, name, app, owner }: { id: string; name: string; app: boolean; owner?: string }) {
  return (
    <ConfirmButton
      label="Revoke"
      ariaLabel={`Revoke ${name}${owner ? ` for ${owner}` : ""}`}
      className="btn-ghost h-8 px-2.5 text-[12.5px] text-red-700 hover:bg-red-50"
      title={`Revoke ${name}?`}
      confirm="Revoke"
      action={revokeTokenAction}
      fields={{ id }}
    >
      <p>
        {app ? `${name} is disconnected from ${owner ? `${owner}'s` : "your"} account at once.` : `Anything using this token${owner ? `, which is ${owner}'s,` : ""} stops working at once, such as an AI assistant or Carmia Capture.`}
      </p>
      <p>{app ? "To use it again, connect it again from the app." : "This can't be undone. To connect again, make a new token."}</p>
    </ConfirmButton>
  );
}
