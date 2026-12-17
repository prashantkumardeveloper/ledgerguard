"use client";

import React, { useCallback, useEffect, useState } from "react";
import { UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { ErrorBanner, StatusBadge } from "@/components/RiskBadge";
import { useAuth, type AuthUser } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";

export default function UsersPage() {
  const { user: currentUser } = useAuth();
  const isAdmin = currentUser?.role_name === "Admin";

  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [roleName, setRoleName] = useState<"Analyst" | "Supervisor" | "Admin">("Analyst");
  const [department, setDepartment] = useState("Financial Crime Compliance");

  const loadUsers = useCallback(async () => {
    setError(null);
    try {
      const res = await api.get<AuthUser[]>("/users");
      setUsers(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/users", {
        full_name: fullName,
        email,
        password,
        role_name: roleName,
        department,
      });
      toast.success(`User ${email} created`);
      setShowCreate(false);
      setFullName("");
      setEmail("");
      setPassword("");
      loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create user");
    }
  };

  const handleUpdate = async (
    id: number,
    payload: { role_name?: string; is_active?: boolean }
  ) => {
    try {
      await api.patch(`/users/${id}`, payload);
      toast.success("User permissions updated");
      loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update user");
    }
  };

  return (
    <AppShell
      title="User & Role Management"
      subtitle="Manage Admin, Supervisor, and Analyst access controls"
      actions={
        isAdmin && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
          >
            <UserPlus className="h-3.5 w-3.5" /> Add User
          </button>
        )
      }
    >
      <div className="space-y-4">
        {error && <ErrorBanner message={error} onRetry={loadUsers} />}

        {loading ? (
          <div className="h-56 animate-pulse rounded-xl border border-border bg-card" />
        ) : (
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Last Login</th>
                    {isAdmin && <th className="px-4 py-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-foreground">{u.full_name}</p>
                        <p className="text-muted-foreground">{u.email}</p>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{u.department}</td>
                      <td className="px-4 py-3">
                        {isAdmin ? (
                          <select
                            value={u.role_name}
                            onChange={(e) => handleUpdate(u.id, { role_name: e.target.value })}
                            aria-label={`Change role for ${u.email}`}
                            className="rounded border border-input bg-background px-2 py-1 text-xs"
                          >
                            <option value="Admin">Admin</option>
                            <option value="Supervisor">Supervisor</option>
                            <option value="Analyst">Analyst</option>
                          </select>
                        ) : (
                          <span className="font-semibold">{u.role_name}</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={u.is_active ? "Active" : "Disabled"} />
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {formatDateTime(u.last_login_at)}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            disabled={u.id === currentUser?.id}
                            onClick={() => handleUpdate(u.id, { is_active: !u.is_active })}
                            className="rounded border border-border px-2.5 py-1 hover:bg-accent disabled:opacity-40"
                          >
                            {u.is_active ? "Deactivate" : "Activate"}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-semibold">Provision New User</h2>
              <button type="button" onClick={() => setShowCreate(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block text-muted-foreground mb-1">Full Name</label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-muted-foreground mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-muted-foreground mb-1">Role</label>
                  <select
                    value={roleName}
                    onChange={(e) => setRoleName(e.target.value as "Analyst" | "Supervisor" | "Admin")}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="Analyst">Analyst</option>
                    <option value="Supervisor">Supervisor</option>
                    <option value="Admin">Admin</option>
                  </select>
                </div>
                <div>
                  <label className="block text-muted-foreground mb-1">Department</label>
                  <input
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-muted-foreground mb-1">Initial Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-border px-4 py-2 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground"
                >
                  Create User
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
