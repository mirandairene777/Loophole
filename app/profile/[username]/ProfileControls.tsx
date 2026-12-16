"use client";

import { displayHandle } from "@/utils/ranks";
import { useEffect, useId, useOptimistic, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { Award, Building2, Link2, Pencil, Trash2, UserPlus, UsersRound, X } from "lucide-react";
import { motion } from "motion/react";
import BuilderAvatar from "@/components/BuilderAvatar";
import HunterBadge from "@/components/HunterBadge";
import { MotionButton, SpringModal } from "@/components/ui/motion-primitives";
import { usePrefersReducedMotion } from "@/components/ui/use-prefers-reduced-motion";
import { avatarColors, avatarIcons, avatarKey, resolveAvatarPreset, type AvatarPreset } from "@/lib/builder-avatar";
import { loginUrl } from "@/lib/navigation";
import type { FollowCounts, FollowList } from "@/lib/social";
import { portfolioUrl, profileUrl, type Profile, type System } from "@/lib/systems";
import { changeFollow, deleteSystem, loadFollowList, saveProfile, saveSystem } from "./actions";

function DialogHeading({ id, title, close, pending }: {
  id: string; title: string; close: () => void; pending?: boolean;
}) {
  return (
    <div className="dialog-heading">
      <h2 id={id}>{title}</h2>
      <button type="button" className="button" onClick={close} disabled={pending} aria-label="Close dialog">
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

function EditDialog({ open, title, submitLabel, close, save, children, destructive = false }: {
  open: boolean;
  title: string;
  submitLabel: string;
  close: () => void;
  save: (form: FormData) => Promise<string | null>;
  children: ReactNode;
  destructive?: boolean;
}) {
  const id = useId();
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function dismiss() {
    if (pending) return;
    setError("");
    close();
  }

  return (
    <SpringModal open={open} onClose={dismiss} labelledBy={id}>
      <DialogHeading id={id} title={title} close={dismiss} pending={pending} />
      <form className="fields" onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        const values = new FormData(event.currentTarget);
        setError("");
        startTransition(async () => {
          try {
            const result = await save(values);
            if (result) setError(result);
            else close();
          } catch {
            setError("Could not complete this request. Try again.");
          }
        });
      }}>
        <fieldset disabled={pending} className="social-fields">{children}</fieldset>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="social-actions">
          <MotionButton className="button" type="button" onClick={dismiss} disabled={pending}>Cancel</MotionButton>
          <MotionButton className={destructive ? "button social-delete" : "button primary"} type="submit" disabled={pending}>
            {pending ? (destructive ? "Deleting…" : "Saving…") : submitLabel}
          </MotionButton>
        </div>
      </form>
    </SpringModal>
  );
}

function AvatarPicker({ preset, setPreset }: { preset: AvatarPreset; setPreset: (preset: AvatarPreset) => void }) {
  return (
    <div className="avatar-picker">
      <input type="hidden" name="avatar_preset" value={avatarKey(preset)} />
      <fieldset>
        <legend>Avatar icon</legend>
        <div className="avatar-icon-grid">
          {avatarIcons.map(({ key, label }) => (
            <label key={key}>
              <input className="sr-only" type="radio" name="avatar_icon" value={key} checked={preset.icon === key}
                onChange={() => setPreset({ ...preset, icon: key })} />
              <span className="avatar-icon-option">
                <BuilderAvatar profile={{ username: null, avatar_url: avatarKey({ ...preset, icon: key }) }} size={30} />
                {label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Accent color</legend>
        <div className="avatar-color-grid">
          {avatarColors.map(({ key, label, light }) => (
            <label key={key}>
              <input className="sr-only" type="radio" name="avatar_color" value={key} checked={preset.color === key}
                onChange={() => setPreset({ ...preset, color: key })} />
              <span className="avatar-color-option">
                <span className="avatar-color-swatch" style={{ backgroundColor: light }} aria-hidden="true" />
                {label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

function FollowMembers({ profileId, direction }: { profileId: string; direction: FollowList }) {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [next, setNext] = useState<string>();
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function load(cursor?: string) {
    setError("");
    startTransition(async () => {
      try {
        const result = await loadFollowList(profileId, direction, cursor);
        if ("error" in result) {
          setError(result.error ?? "Could not load this list.");
          return;
        }
        setProfiles((current) => cursor ? [...current, ...result.profiles] : result.profiles);
        setNext(result.next);
        setLoaded(true);
      } catch {
        setError("Could not load this list. Try again.");
      }
    });
  }

  useEffect(() => {
    let mounted = true;
    async function initialLoad() {
      try {
        const result = await loadFollowList(profileId, direction);
        if (!mounted) return;
        if ("error" in result) setError(result.error ?? "Could not load this list.");
        else {
          setProfiles(result.profiles);
          setNext(result.next);
          setLoaded(true);
        }
      } catch {
        if (mounted) setError("Could not load this list. Try again.");
      }
    }
    void initialLoad();
    return () => { mounted = false; };
  }, [profileId, direction]);

  return (
    <div className="follow-members">
      {!!profiles.length && <ul>
        {profiles.map((profile) => (
          <li key={profile.id}>
            <BuilderAvatar profile={profile} size={34} />
            <div>
              <strong>{profile.full_name || displayHandle(profile.username)}</strong>
              {profile.username && <Link href={profileUrl(profile.username)} className="handle mono">@{displayHandle(profile.username)}</Link>}
            </div>
          </li>
        ))}
      </ul>}
      {loaded && !profiles.length && <p className="muted">{direction === "followers" ? "No followers yet." : "No followed builders yet."}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {(pending || (!loaded && !error)) && <p role="status" className="muted">Loading builders…</p>}
      {(next || error) && !pending && <button type="button" className="button" onClick={() => load(next)}>
        {error ? "Try again" : "Load more"}
      </button>}
    </div>
  );
}

export function ProfileControls({ profile, counts, own, signedIn, initialFollowing, demo }: {
  profile: Profile;
  counts: FollowCounts;
  own: boolean;
  signedIn: boolean;
  initialFollowing: boolean;
  demo: boolean;
}) {
  const [modal, setModal] = useState<FollowList | null>(null);
  const [editing, setEditing] = useState(false);
  const [preset, setPreset] = useState(() => resolveAvatarPreset(profile.avatar_url, profile.username));
  const [editError, setEditError] = useState("");
  const [saving, startSave] = useTransition();
  const [following, setFollowing] = useOptimistic(initialFollowing);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const reduced = usePrefersReducedMotion();
  const listId = useId();
  const direction = modal;
  const listTitle = direction === "following" ? "Following" : "Followers";
  const followers = Math.max(0, counts.followers + Number(following) - Number(initialFollowing));
  const website = portfolioUrl(profile.website_url);

  function toggle() {
    setError("");
    startTransition(async () => {
      setFollowing(!following);
      try {
        const result = await changeFollow(profile.id, !following);
        if (result) setError(result);
      } catch {
        setError("Could not update your follow. Try again.");
      }
    });
  }

  return (
    <aside className="builder-identity w-full md:w-[296px] shrink-0" aria-label="Builder identity">
      <div className="builder-portrait">
        <BuilderAvatar profile={editing ? { ...profile, avatar_url: avatarKey(preset) } : profile} size={296} />
        <div className="builder-rank"><HunterBadge points={profile.loophole_points} /></div>
      </div>
      {editing ? (
        <form className="fields builder-edit" onSubmit={(event) => {
          event.preventDefault();
          if (saving) return;
          const values = new FormData(event.currentTarget);
          setEditError("");
          startSave(async () => {
            try {
              const result = await saveProfile(values);
              if (result) setEditError(result);
              else setEditing(false);
            } catch {
              setEditError("Could not save your profile. Try again.");
            }
          });
        }}>
          <fieldset className="social-fields" disabled={saving}>
            <AvatarPicker preset={preset} setPreset={setPreset} />
            <label>Name<input name="full_name" defaultValue={profile.full_name ?? ""} required maxLength={100} /></label>
            <label>Bio<textarea name="bio" defaultValue={profile.bio ?? ""} rows={3} maxLength={160} /></label>
            <label>Role / School / Org<input name="role_tag" defaultValue={profile.role_tag} required maxLength={60} /></label>
            <label>Website / Portfolio<input name="website_url" inputMode="url" defaultValue={profile.website_url ?? ""} maxLength={300} /></label>
          </fieldset>
          {editError && <p className="error" role="alert">{editError}</p>}
          <div className="social-actions">
            <MotionButton className="button primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</MotionButton>
            <MotionButton className="button" type="button" disabled={saving} onClick={() => setEditing(false)}>Cancel</MotionButton>
          </div>
        </form>
      ) : (
        <>
          <div className="builder-names">
            <h1>{profile.full_name || displayHandle(profile.username)}</h1>
            <p className="mono">@{displayHandle(profile.username)}</p>
          </div>
          {own ? (
            <MotionButton type="button" className="button builder-identity-action" onClick={() => {
              setPreset(resolveAvatarPreset(profile.avatar_url, profile.username));
              setEditError("");
              setEditing(true);
            }}>
              <Pencil size={14} aria-hidden="true" /> Edit profile
            </MotionButton>
          ) : !demo && (signedIn ? (
            <motion.button type="button" className={"button builder-identity-action" + (following ? " following-button" : " primary")}
              aria-pressed={following} disabled={pending} whileTap={reduced ? undefined : { scale: 0.92 }}
              transition={{ type: "spring", stiffness: 500, damping: 28 }} onClick={toggle}>
              {!following && <UserPlus size={15} aria-hidden="true" />}
              {following ? "Unfollow" : "Follow"}
            </motion.button>
          ) : <Link className="button primary builder-identity-action" href={loginUrl(profileUrl(profile.username ?? ""))}>Follow</Link>)}
          {profile.bio && <p className="profile-bio">{profile.bio}</p>}
        </>
      )}
      <div className="social-actions profile-controls">
        <UsersRound size={15} aria-hidden="true" />
        <button type="button" className="social-count" onClick={() => setModal("followers")} aria-haspopup="dialog">
          <strong>{followers}</strong> followers
        </button>
        <span aria-hidden="true">·</span>
        <button type="button" className="social-count" onClick={() => setModal("following")} aria-haspopup="dialog">
          <strong>{counts.following}</strong> following
        </button>
      </div>
      {!editing && <ul className="builder-metadata">
        <li><Building2 size={16} aria-hidden="true" />{profile.role_tag}</li>
        {website && <li><Link2 size={16} aria-hidden="true" /><a href={website} target="_blank" rel="noopener noreferrer">
          {website.replace(/^https:\/\//, "").replace(/\/$/, "")}
        </a></li>}
        <li><Award size={16} aria-hidden="true" /><HunterBadge points={profile.loophole_points} />{profile.loophole_points} pts</li>
      </ul>}
      {error && <p role="alert" className="error">{error}</p>}
      <SpringModal open={direction !== null} onClose={() => setModal(null)} labelledBy={listId}>
        <DialogHeading id={listId} title={listTitle} close={() => setModal(null)} />
        {direction && !demo && <FollowMembers key={direction} profileId={profile.id} direction={direction} />}
        {direction && demo && <p className="rail-empty">{direction === "followers" ? "No followers yet." : "No followed builders yet."}</p>}
      </SpringModal>
    </aside>
  );
}

export function SystemManagement({ system }: { system: System }) {
  const [mode, setMode] = useState<"edit" | "delete" | null>(null);
  return (
    <div className="social-actions system-management" aria-label={"Manage " + system.title}>
      <MotionButton type="button" className="button" onClick={() => setMode("edit")} aria-haspopup="dialog">
        <Pencil size={14} aria-hidden="true" /> Edit
      </MotionButton>
      <MotionButton type="button" className="button social-delete" onClick={() => setMode("delete")} aria-haspopup="dialog">
        <Trash2 size={14} aria-hidden="true" /> Delete
      </MotionButton>
      <EditDialog open={mode === "edit"} title="Edit system" submitLabel="Save system"
        close={() => setMode(null)} save={(form) => saveSystem(system.id, form)}>
        <label>Title<input name="title" defaultValue={system.title} required maxLength={100} /></label>
        <label>Tagline<input name="tagline" defaultValue={system.tagline} required maxLength={180} /></label>
        <label>Description<textarea name="description" defaultValue={system.description} rows={6} required maxLength={6000} /></label>
        <label>Live URL<input type="url" name="live_demo_url" defaultValue={system.live_demo_url ?? ""} /></label>
        <label className="toggle"><input type="checkbox" name="collab_open" defaultChecked={system.collab_open} /> Open for Collab</label>
      </EditDialog>
      <EditDialog open={mode === "delete"} title="Delete system?" submitLabel="Delete system" destructive
        close={() => setMode(null)} save={() => deleteSystem(system.id)}>
        <p><strong>{system.title}</strong> and its feedback will be permanently deleted.</p>
      </EditDialog>
    </div>
  );
}
