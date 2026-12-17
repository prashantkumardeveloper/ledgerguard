"use client";

import React, { useState } from "react";
import { KeyRound, ShieldCheck, UserCircle } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";

export default function ProfilePage() {
  const { user } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post("/auth/change-password", {
        current_password: currentPassword,
        new_password: newPassword,
      });
      toast.success("Password updated successfully");
      setCurrentPassword("");
      setNewPassword("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Password update failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Profile & Security"
      subtitle="Account details, role-based capabilities, and credential management"
    >
      {user && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 rounded-xl border border-border bg-card p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/15 text-primary">
                <UserCircle className="h-7 w-7" />
              </div>
              <div>
                <h2 className="text-base font-semibold">{user.full_name}</h2>
                <p className="text-xs text-muted-foreground">{user.email}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-3 border-t border-border text-xs">
              <div>
                <span className="text-muted-foreground">Role</span>
                <p className="font-semibold text-primary mt-0.5">{user.role_name}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Department</span>
                <p className="font-medium mt-0.5">{user.department}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Last Login</span>
                <p className="mt-0.5">{formatDateTime(user.last_login_at)}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Account Created</span>
                <p className="mt-0.5">{formatDateTime(user.created_at)}</p>
              </div>
            </div>

            <div className="pt-3 border-t border-border space-y-2">
              <p className="text-xs font-semibold flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-500" /> Granted Role Permissions
              </p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(user.permissions || {}).map(([perm, enabled]) => (
                  <span
                    key={perm}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-mono ${
                      enabled
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                        : "border-border bg-muted text-muted-foreground"
                    }`}
                  >
                    {perm}: {enabled ? "yes" : "no"}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 rounded-xl border border-border bg-card p-6 space-y-4">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" /> Update Password
            </h2>
            <form onSubmit={handlePasswordChange} className="space-y-3 text-xs">
              <div>
                <label className="block text-muted-foreground mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-muted-foreground mb-1">New Password (min 8 chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                {saving ? "Updating..." : "Change Password"}
              </button>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
