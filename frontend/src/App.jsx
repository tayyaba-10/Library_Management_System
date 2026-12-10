
import { useEffect, useState } from "react";
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { apiRequest } from "./api";
import ManageBooks from "./pages/librarian/ManageBooks";
import ManageStudents from "./pages/admin/ManageStudents";
import AddStudent from "./pages/admin/AddStudent";
import EditStudent from "./pages/admin/EditStudent";
import ManageFaculty from "./pages/admin/ManageFaculty";
import ManageLibrarians from "./pages/admin/ManageLibrarians";
import Dashboard from "./pages/Dashboard";
import IssueBooks from "./pages/librarian/IssueBooks";
import ReturnBooks from "./pages/librarian/ReturnBooks";
import ReissueBooks from "./pages/librarian/ReissueBooks";
import ManageLoans from "./pages/librarian/ManageLoans";
import FinesDamage from "./pages/librarian/FinesDamage";
import ManageReservations from "./pages/librarian/ManageReservations";
import BrowseBooks from "./pages/borrower/BrowseBooks";
import MyLoans from "./pages/borrower/MyLoans";
import MyReservations from "./pages/borrower/MyReservations";
import Favourites from "./pages/borrower/Favourites";
import Profile from "./pages/Profile";
import ProfileChangeRequests from "./pages/ProfileChangeRequests";
import EmailNotifications from "./pages/librarian/EmailNotifications";
import { applyTheme, defaultThemeForRole, themeStorageKey } from "./theme";
import "./App.css";
import "./theme.css";

function getStoredUser() {
    const storedUser = localStorage.getItem("user");
    if (!storedUser) return null;

    try {
        return JSON.parse(storedUser);
    } catch {
        return null;
    }
}

// LOGIN PAGE

function Login() {
    const [identifier, setIdentifier] = useState("");
    const [password, setPassword] = useState("");
    const [message, setMessage] = useState("");
    const [loading, setLoading] = useState(false);

    const navigate = useNavigate();

    useEffect(() => {
        applyTheme("pixel-light");
    }, []);

    const handleLogin = async (e) => {
        e.preventDefault();
        setMessage("");
        setLoading(true);

        try {
            const response = await fetch(
                "http://localhost:5000/api/auth/login",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ identifier, password })
                }
            );

            const data = await response.json();

            if (!response.ok) {
                setMessage(data.message || "Login failed.");
                return;
            }

            localStorage.setItem("token", data.token);
            localStorage.setItem("user", JSON.stringify(data.user));

            navigate("/dashboard");
        } catch {
            setMessage("Unable to connect to the server.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="login-container">
            <div className="login-landing">
                <section className="login-promo">
                    <span className="eyebrow">NORTHSTAR UNIVERSITY LIBRARY</span>
                    <div className="pixel-library-art" aria-hidden="true">
                        <span className="pixel-star">✦</span>
                        <div className="pixel-shelf">
                            <i /><i /><i /><i /><i /><i />
                        </div>
                        <div className="pixel-book-stack"><i /><i /><i /><i /></div>
                        <span className="pixel-sparkle">✧</span>
                    </div>
                    <h2>Find a little wonder<br />between the covers.</h2>
                    <p>Browse the collection, keep your reading close, and pick up right where curiosity leads.</p>
                    <div className="login-promo-tags"><span>500+ titles</span><span>Made for learners</span></div>
                </section>
                <div className="login-card">
                    <div className="logo" aria-hidden="true">
                        <svg viewBox="0 0 32 32" focusable="false">
                            <path d="M4.5 6.5c4.2-1.3 7.9-.8 11.5 1.5v17c-3.6-2.3-7.3-2.8-11.5-1.5z" />
                            <path d="M27.5 6.5c-4.2-1.3-7.9-.8-11.5 1.5v17c3.6-2.3 7.3-2.8 11.5-1.5z" />
                            <path d="M8 11h4m-4 4h4m8-4h4m-4 4h4" />
                        </svg>
                    </div>
                    <span className="eyebrow">WELCOME BACK</span>
                    <h1>Sign in to your library</h1>
                    <p className="subtitle">Your next chapter is waiting.</p>

                    <form onSubmit={handleLogin}>
                        <label htmlFor="login-identifier">ID / Username</label>
                        <input
                            id="login-identifier"
                            type="text"
                            placeholder="Enter your ID or username"
                            value={identifier}
                            onChange={(e) => setIdentifier(e.target.value)}
                            required
                        />

                        <label htmlFor="login-password">Password</label>
                        <input
                            id="login-password"
                            type="password"
                            placeholder="Enter your password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            required
                        />

                        <button type="submit" disabled={loading}>
                            {loading ? "Opening your library…" : "Continue to library"}
                        </button>
                    </form>

                    {message && <p className="message">{message}</p>}
                    <p className="footer">Library Management System © 2026</p>
                </div>
            </div>
        </div>
    );
}

function AppHeader() {
    const navigate = useNavigate();
    const [profile, setProfile] = useState(null);
    const user = getStoredUser();
    const role = user?.role?.toLowerCase();
    const storageKey = themeStorageKey(user);
    const borrower = role === "student" || role === "faculty";
    const navigation = borrower
        ? [
            ["Browse books", "/books"],
            ["My loans", "/my-loans"],
            ["Reservations", "/my-reservations"],
            ["Saved books", "/favourites"]
        ]
        : role === "librarian"
            ? [
                ["Catalogue", "/books"],
                ["Manage loans", "/manage-loans"],
                ["Reservations", "/reservations"],
            ["Fines & damage", "/fines"],
            ["Email notices", "/email-notifications"],
            ["Profile requests", "/profile-requests"]
            ]
            : role === "admin"
                ? [
                ["Catalogue preview", "/books"],
                    ["Students", "/students"],
                    ["Faculty", "/faculty"],
                ["Librarians", "/librarians"],
                ["Profile requests", "/profile-requests"]
                ]
                : [];

    useEffect(() => {
        let active = true;
        applyTheme(localStorage.getItem(storageKey) || defaultThemeForRole(role));
        apiRequest("/profile")
            .then((data) => {
            if (active) {
                setProfile(data.profile);
                applyTheme(data.profile.theme_preference);
                localStorage.setItem(storageKey, data.profile.theme_preference);
            }
            })
            .catch((error) => {
                console.error("Load profile header error:", error);
            });
        return () => {
            active = false;
        };
    }, [role, storageKey]);

    const logout = () => {
        localStorage.removeItem("token");
        localStorage.removeItem("user");
        applyTheme("classic");
        navigate("/");
    };

    return (
        <header className="app-topbar">
            <Link className="app-brand" to="/dashboard">
                <span className="brand-mark" aria-hidden="true">
                    <svg viewBox="0 0 32 32" focusable="false">
                        <path d="M4.5 6.5c4.2-1.3 7.9-.8 11.5 1.5v17c-3.6-2.3-7.3-2.8-11.5-1.5z" />
                        <path d="M27.5 6.5c-4.2-1.3-7.9-.8-11.5 1.5v17c3.6-2.3 7.3-2.8 11.5-1.5z" />
                        <path d="M8 11h4m-4 4h4m8-4h4m-4 4h4" />
                    </svg>
                </span>
                <span>Northstar <small>University Library</small></span>
            </Link>
            <nav className="app-main-nav" aria-label="Main navigation">
                <NavLink to="/dashboard">Home</NavLink>
                {navigation.map(([label, path]) => (
                    <NavLink key={path} to={path}>{label}</NavLink>
                ))}
            </nav>
            <div className="app-user-menu">
                <Link className="app-profile-link" to="/profile">
                    <span className="header-avatar">
                        {profile?.profile_photo
                            ? <img src={profile.profile_photo} alt="" />
                            : (profile?.full_name || user?.name || "U").split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
                    </span>
                    <span className="header-user-name">{profile?.full_name || user?.name || "My profile"}</span>
                </Link>
                <button className="header-logout" onClick={logout}>Sign out</button>
            </div>
        </header>
    );
}

function ProtectedRoute({ children, allowedRoles }) {
    const token = localStorage.getItem("token");

    if (!token) {
        return <Navigate to="/" replace />;
    }

    const user = getStoredUser();

    if (allowedRoles && !allowedRoles.includes(user?.role?.toLowerCase())) {
        return <Navigate to="/dashboard" replace />;
    }

    return (
        <>
            <AppHeader />
            {children}
        </>
    );
}

function BookPage() {
    const user = getStoredUser();
    if (user?.role?.toLowerCase() === "librarian") return <ManageBooks />;
    if (["student", "faculty", "admin"].includes(user?.role?.toLowerCase())) return <BrowseBooks />;
    return <Navigate to="/dashboard" replace />;
}

// APP ROUTES

function App() {
    return (
        <BrowserRouter>
            <Routes>
                <Route path="/" element={<Login />} />

                <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
                <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
                <Route path="/profile-requests" element={<ProtectedRoute allowedRoles={["admin", "librarian"]}><ProfileChangeRequests /></ProtectedRoute>} />
                <Route path="/email-notifications" element={<ProtectedRoute allowedRoles={["librarian"]}><EmailNotifications /></ProtectedRoute>} />
                <Route path="/students" element={<ProtectedRoute allowedRoles={["admin"]}><ManageStudents /></ProtectedRoute>} />
                <Route path="/students/add" element={<ProtectedRoute allowedRoles={["admin"]}><AddStudent /></ProtectedRoute>} />
                <Route path="/students/edit/:id" element={<ProtectedRoute allowedRoles={["admin"]}><EditStudent /></ProtectedRoute>} />
                <Route path="/faculty" element={<ProtectedRoute allowedRoles={["admin"]}><ManageFaculty /></ProtectedRoute>} />
                <Route path="/librarians" element={<ProtectedRoute allowedRoles={["admin"]}><ManageLibrarians /></ProtectedRoute>} />
                <Route path="/books" element={<ProtectedRoute allowedRoles={["admin", "librarian", "student", "faculty"]}><BookPage /></ProtectedRoute>} />
                <Route path="/issue-book" element={<ProtectedRoute allowedRoles={["librarian"]}><IssueBooks /></ProtectedRoute>} />
                <Route path="/return-book" element={<ProtectedRoute allowedRoles={["librarian"]}><ReturnBooks /></ProtectedRoute>} />
                <Route path="/reissue-book" element={<ProtectedRoute allowedRoles={["librarian"]}><ReissueBooks /></ProtectedRoute>} />
                <Route path="/manage-loans" element={<ProtectedRoute allowedRoles={["librarian"]}><ManageLoans /></ProtectedRoute>} />
                <Route path="/fines" element={<ProtectedRoute allowedRoles={["librarian"]}><FinesDamage /></ProtectedRoute>} />
                <Route path="/reservations" element={<ProtectedRoute allowedRoles={["librarian"]}><ManageReservations /></ProtectedRoute>} />
                <Route path="/my-loans" element={<ProtectedRoute allowedRoles={["student", "faculty"]}><MyLoans /></ProtectedRoute>} />
                <Route path="/my-reservations" element={<ProtectedRoute allowedRoles={["student", "faculty"]}><MyReservations /></ProtectedRoute>} />
                <Route path="/favourites" element={<ProtectedRoute allowedRoles={["student", "faculty"]}><Favourites /></ProtectedRoute>} />
                <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
        </BrowserRouter>
    );
}

export default App;
