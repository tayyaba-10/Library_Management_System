import { useEffect, useState } from "react";
import { apiRequest } from "../api";
import { applyTheme, themeStorageKey, THEMES } from "../theme";

function initials(name = "") {
    return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase() || "?";
}

function Profile() {
    const [profile, setProfile] = useState(null);
    const [theme, setTheme] = useState("classic");
    const [requests, setRequests] = useState([]);
    const [requestChanges, setRequestChanges] = useState({ full_name: "", email: "", department: "" });
    const [requestReason, setRequestReason] = useState("");
    const [selectedImage, setSelectedImage] = useState("");
    const [selectedAvatar, setSelectedAvatar] = useState("");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    useEffect(() => {
        let active = true;
        apiRequest("/profile")
            .then((data) => {
                if (active) {
                    setProfile(data.profile);
                    setTheme(data.profile.theme_preference);
                    applyTheme(data.profile.theme_preference);
                }
            })
            .catch((requestError) => {
                if (active) setError(requestError.message);
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, []);

    const profileRole = profile?.role;
    useEffect(() => {
        if (!profileRole) return undefined;
        let active = true;
        apiRequest("/profile/requests/mine")
            .then((data) => {
                if (active) setRequests(data);
            })
            .catch((requestError) => {
                if (active) setError(requestError.message);
            });
        return () => {
            active = false;
        };
    }, [profileRole]);

    const saveTheme = async () => {
        setSaving(true);
        setError("");
        setMessage("");
        try {
            const result = await apiRequest("/profile/preferences", {
                method: "PUT",
                body: JSON.stringify({ theme_preference: theme })
            });
            setTheme(result.theme_preference);
            applyTheme(result.theme_preference);
            const user = JSON.parse(localStorage.getItem("user") || "null");
            localStorage.setItem(themeStorageKey(user), result.theme_preference);
            setProfile((current) => ({ ...current, theme_preference: result.theme_preference }));
            setMessage("Theme preference saved.");
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSaving(false);
        }
    };

    const submitProfileRequest = async (event) => {
        event.preventDefault();
        const changes = Object.fromEntries(
            Object.entries(requestChanges)
                .filter(([field, value]) => value.trim() && value.trim() !== String(profile[field] || ""))
        );
        if (!Object.keys(changes).length) {
            setError("Enter at least one new name, email, or department value.");
            return;
        }

        setSaving(true);
        setError("");
        setMessage("");
        try {
            const result = await apiRequest("/profile/requests", {
                method: "POST",
                body: JSON.stringify({ requested_changes: changes, reason: requestReason })
            });
            setRequests((current) => [{ ...result.request, requested_changes: changes }, ...current]);
            setRequestChanges({ full_name: "", email: "", department: "" });
            setRequestReason("");
            setMessage("Your request has been sent to the library team.");
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSaving(false);
        }
    };

    const chooseImage = (event) => {
        const file = event.target.files?.[0];
        setError("");
        setMessage("");
        setSelectedImage("");
        setSelectedAvatar("");
        if (!file) return;
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
            setError("Choose a JPEG, PNG, or WebP photo.");
            event.target.value = "";
            return;
        }
        if (file.size > 2 * 1024 * 1024) {
            setError("Photo must be smaller than 2 MB.");
            event.target.value = "";
            return;
        }

        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === "string") setSelectedImage(reader.result);
        };
        reader.onerror = () => setError("The selected photo could not be read.");
        reader.readAsDataURL(file);
    };

    const savePhoto = async (choice) => {
        setSaving(true);
        setError("");
        setMessage("");
        try {
            const result = await apiRequest("/profile/photo", {
                method: "PUT",
                body: JSON.stringify(choice)
            });
            setProfile((current) => ({ ...current, profile_photo: result.profile_photo }));
            setSelectedImage("");
            setSelectedAvatar("");
            setMessage(result.message);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return <main className="borrower-page"><div className="catalogue-loading">Loading your profile…</div></main>;
    }

    if (!profile) {
        return <main className="borrower-page"><div className="app-alert error" role="alert">{error || "Profile unavailable."}</div></main>;
    }

    const photo = selectedImage || selectedAvatar || profile.profile_photo;
    const avatars = Array.from({ length: 60 }, (_, index) => `/avatars/cat-avatar-${String(index + 1).padStart(2, "0")}.png`);

    return (
        <main className="borrower-page profile-page">
            <header className="borrower-page-heading">
                <div>
                    <span className="eyebrow">ACCOUNT SETTINGS</span>
                    <h1>My profile</h1>
                    <p>Your library account details and profile photo.</p>
                </div>
            </header>

            {message && <div className="app-alert success" role="status">{message}</div>}
            {error && <div className="app-alert error" role="alert">{error}</div>}

            <section className="profile-card">
                <div className="profile-photo-panel">
                    <div className="profile-photo-section">
                        <div className="profile-avatar">
                            {photo
                                ? <img src={photo} alt={`${profile.full_name} profile`} />
                                : <span>{initials(profile.full_name)}</span>}
                        </div>
                        <div>
                            <h2>{profile.full_name}</h2>
                            <span className="profile-role">{profile.role}</span>
                            <p>Upload a photo (JPEG, PNG, WebP, up to 2 MB) or choose a cartoon avatar.</p>
                            <label className="button-outline profile-upload-label">
                                Upload photo
                                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseImage} />
                            </label>
                            {selectedImage && (
                                <button className="button-primary" onClick={() => savePhoto({ image: selectedImage })} disabled={saving}>
                                    {saving ? "Saving…" : "Save photo"}
                                </button>
                            )}
                            {profile.profile_photo && (
                                <button className="button-quiet" onClick={() => savePhoto({ image: null })} disabled={saving}>
                                    Remove photo
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="profile-avatar-picker">
                        <h3>Choose a cartoon avatar</h3>
                        <div className="profile-avatar-grid" aria-label="Available cartoon avatars">
                            {avatars.map((avatar, index) => (
                                <button
                                    className={selectedAvatar === avatar ? "selected" : ""}
                                    key={avatar}
                                    type="button"
                                    aria-label={`Choose cat avatar ${index + 1}`}
                                    aria-pressed={selectedAvatar === avatar}
                                    onClick={() => {
                                        setSelectedAvatar(avatar);
                                        setSelectedImage("");
                                        setError("");
                                        setMessage("");
                                    }}
                                >
                                    <img src={avatar} alt="" loading="lazy" />
                                </button>
                            ))}
                        </div>
                        {selectedAvatar && (
                            <button className="button-primary" onClick={() => savePhoto({ avatar: selectedAvatar })} disabled={saving}>
                                {saving ? "Saving…" : "Save cartoon avatar"}
                            </button>
                        )}
                    </div>
                </div>

                <div className="profile-details">
                    <h3>Account information</h3>
                    <dl>
                        <div><dt>Full name</dt><dd>{profile.full_name}</dd></div>
                        <div><dt>Email</dt><dd>{profile.email}</dd></div>
                        <div><dt>{profile.account_label}</dt><dd>{profile.account_identifier}</dd></div>
                        {profile.department && <div><dt>Department / programme</dt><dd>{profile.department}</dd></div>}
                        <div><dt>Account type</dt><dd>{profile.role}</dd></div>
                    </dl>
                    <p className="profile-note">For changes to your name, email, or department, contact a library administrator.</p>
                </div>
            </section>

            <section className="profile-preferences-card">
                <div>
                    <span className="eyebrow">PERSONALIZE YOUR SPACE</span>
                    <h2>Choose your library theme</h2>
                    <p>Classic keeps the simple library style. Pixel pastel themes add a soft pixel-grid texture in light or dark colors.</p>
                </div>
                <div className="theme-choice-group" role="radiogroup" aria-label="Library theme">
                    {THEMES.map((option) => (
                        <label className={`theme-choice theme-choice-${option.value} ${theme === option.value ? "selected" : ""}`} key={option.value}>
                            <input
                                type="radio"
                                name="theme"
                                value={option.value}
                                checked={theme === option.value}
                                onChange={() => {
                                    setTheme(option.value);
                                    applyTheme(option.value);
                                }}
                            />
                            <span className="theme-choice-swatch" aria-hidden="true" />
                            <span>{option.label}</span>
                        </label>
                    ))}
                </div>
                <button className="button-primary" onClick={saveTheme} disabled={saving || theme === profile.theme_preference}>
                    {saving ? "Saving…" : "Save theme"}
                </button>
            </section>

            <section className="profile-preferences-card profile-request-form-card">
                <div>
                    <span className="eyebrow">ACCOUNT SUPPORT</span>
                    <h2>Request an account change</h2>
                    <p>Ask a librarian or administrator to update your name, email, or department. Requests are reviewed before your account is changed.</p>
                </div>
                <form className="profile-request-form" onSubmit={submitProfileRequest}>
                    <label>
                        Full name
                        <input value={requestChanges.full_name} onChange={(event) => setRequestChanges((current) => ({ ...current, full_name: event.target.value }))} placeholder={profile.full_name} maxLength="100" />
                    </label>
                    <label>
                        Email
                        <input type="email" value={requestChanges.email} onChange={(event) => setRequestChanges((current) => ({ ...current, email: event.target.value }))} placeholder={profile.email} maxLength="100" />
                    </label>
                    {profile.department && (
                        <label>
                            Department / programme
                            <input value={requestChanges.department} onChange={(event) => setRequestChanges((current) => ({ ...current, department: event.target.value }))} placeholder={profile.department} maxLength="100" />
                        </label>
                    )}
                    <label className="profile-request-reason-field">
                        Why does this need updating?
                        <textarea value={requestReason} onChange={(event) => setRequestReason(event.target.value)} minLength="5" maxLength="1000" required rows="3" />
                    </label>
                    <button className="button-primary" type="submit" disabled={saving}>
                        {saving ? "Sending…" : "Send change request"}
                    </button>
                </form>
                <div className="profile-request-history">
                    <h3>Your requests</h3>
                    {requests.length ? requests.map((request) => (
                        <article key={request.request_id}>
                            <span className={`management-status ${request.request_status.toLowerCase()}`}>{request.request_status}</span>
                            <span>{Object.keys(request.requested_changes || {}).map((field) => field.replaceAll("_", " ")).join(", ")}</span>
                            <time>{new Date(request.created_at).toLocaleDateString()}</time>
                        </article>
                    )) : <p>No change requests submitted.</p>}
                </div>
            </section>
        </main>
    );
}

export default Profile;
