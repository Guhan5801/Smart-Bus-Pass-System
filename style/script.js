// ===== APPLICATION STATE =====
const AppState = {
    currentUser: null,
    applications: [],
    passes: [],
    notifications: [],
    currentLanguage: "en",
    currentApplicationId: null,
    selectedPaymentMethod: "card",
    uploadedDocuments: {
        photo: null,
        idProof: null,
    },
    captchaCodes: {},
    notificationCount: 0,
    paymentProcessed: false,
    currentRenewalStep: 1,
    selectedRenewalOption: null,
    currentRenewalPass: null,
    selectedRenewalPaymentMethod: "card",
    renewalData: null,
    staffUsers: [
        {
            staffId: "ADMIN001",
            password: "admin@123",
            name: "Admin Staff",
            department: "administration",
            role: "admin"
        },
        {
            staffId: "VERIFY001",
            password: "verify@123",
            name: "Verification Officer",
            department: "verification",
            role: "verifier"
        },
        {
            staffId: "FINANCE01",
            password: "finance@123",
            name: "Finance Officer",
            department: "finance",
            role: "finance"
        }
    ],
    currentStaffUser: null,
    staffDashboardEventsBound: false,
    supabase: null,
    useSupabase: false,
    connectionIssue: "",
    razorpayConfig: {
        keyId: "",
        companyName: "Erode Smart Bus Pass System",
        themeColor: "#003366"
    },

    // Initialize application
    init: async function () {
        console.log("Initializing application...");
        this.initRazorpayConfig();
        await this.initSupabase();
        this.updateConnectionStatus();
        await this.loadFromStorage();
        this.removeSeedData();

        const safeCall = (fn, label) => {
            try {
                fn.call(this);
            } catch (error) {
                console.error(`Init step failed: ${label}`, error);
            }
        };

        safeCall(this.setupEventListeners, "setupEventListeners");
        safeCall(this.updateUI, "updateUI");
        safeCall(this.generateCaptchas, "generateCaptchas");
        safeCall(this.updateNotificationBadge, "updateNotificationBadge");
        safeCall(this.initProfessionalLogin, "initProfessionalLogin");
        safeCall(this.initRenewPass, "initRenewPass");
        safeCall(this.initTrackStatus, "initTrackStatus");
        safeCall(this.initStaffLogin, "initStaffLogin");
        safeCall(this.bindStaffDashboardButtonFallbacks, "bindStaffDashboardButtonFallbacks");
        safeCall(this.initFileUploads, "initFileUploads");
        safeCall(this.initApplicationForm, "initApplicationForm");
        safeCall(this.initPassPage, "initPassPage");
        safeCall(this.initModalHandlers, "initModalHandlers");
        safeCall(this.initToastSystem, "initToastSystem");

        if (this.currentStaffUser) {
            safeCall(this.showStaffDashboard, "showStaffDashboard");
        }
        this.hideLoading();
        console.log("Application initialized successfully");
    },

    initSupabase: async function () {
        try {
            const defaultConfig = {
                url: "https://eqzypidhduuduhkwdpni.supabase.co",
                anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVxenlwaWRoZHV1ZHVoa3dkcG5pIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIyNjE1MjcsImV4cCI6MjA4NzgzNzUyN30.oTQxGzu30ikKuVYV5ar71nKhYhSnHWkdwA9tEgxK3Zk"
            };

            const config = {
                url: (window.__SUPABASE_CONFIG__?.url || defaultConfig.url || "").trim(),
                anonKey: (window.__SUPABASE_CONFIG__?.anonKey || defaultConfig.anonKey || "").trim()
            };

            if (!window.supabase || !config.url || !config.anonKey) {
                this.useSupabase = false;
                this.connectionIssue = !window.supabase ? "SDK missing" : "Config missing";
                this.updateConnectionStatus();
                console.warn("Supabase config missing. Falling back to local storage mode.");
                return;
            }

            this.supabase = window.supabase.createClient(config.url, config.anonKey);
            this.useSupabase = true;
            this.connectionIssue = "";
            this.updateConnectionStatus();

            this.supabase.auth.onAuthStateChange(async (event, session) => {
                if (event === "SIGNED_IN" && session?.user) {
                    this.setUserFromAuth(session.user);
                    await this.loadRemoteUserData();
                    this.updateUI();
                }

                if (event === "SIGNED_OUT") {
                    this.currentUser = null;
                    this.applications = [];
                    this.passes = [];
                    this.notifications = [];
                    this.saveToStorage();
                    this.updateUI();
                }
            });
        } catch (error) {
            this.useSupabase = false;
            this.connectionIssue = "Init failed";
            this.updateConnectionStatus();
            console.error("Failed to initialize Supabase:", error);
        }
    },

    initRazorpayConfig: function () {
        const externalConfig = window.__RAZORPAY_CONFIG__ || {};
        this.razorpayConfig = {
            keyId: (externalConfig.keyId || "").trim(),
            companyName: (externalConfig.companyName || "Erode Smart Bus Pass System").trim(),
            themeColor: (externalConfig.themeColor || "#003366").trim()
        };
    },

    isRazorpayReady: function () {
        return Boolean(window.Razorpay && this.razorpayConfig.keyId);
    },

    getRazorpayMethodConfig: function (method) {
        const allMethods = { card: true, netbanking: true, upi: true, wallet: true };
        if (!method || !allMethods[method]) return allMethods;

        return {
            card: method === "card",
            netbanking: method === "netbanking",
            upi: method === "upi",
            wallet: method === "wallet"
        };
    },

    openRazorpayCheckout: function ({ amountInRupees, method, description, prefill, notes = {} }) {
        return new Promise((resolve, reject) => {
            if (!this.isRazorpayReady()) {
                reject(new Error("Razorpay is not configured. Add keyId in __RAZORPAY_CONFIG__."));
                return;
            }

            const amountPaise = Math.max(1, Math.round(Number(amountInRupees || 0))) * 100;
            const options = {
                key: this.razorpayConfig.keyId,
                amount: amountPaise,
                currency: "INR",
                name: this.razorpayConfig.companyName,
                description,
                method: this.getRazorpayMethodConfig(method),
                prefill: {
                    name: prefill?.name || this.currentUser?.name || "",
                    email: prefill?.email || this.currentUser?.email || "",
                    contact: prefill?.contact || this.currentUser?.mobile || ""
                },
                notes,
                theme: {
                    color: this.razorpayConfig.themeColor
                },
                modal: {
                    ondismiss: () => reject(new Error("Payment cancelled by user"))
                },
                handler: (response) => {
                    resolve({
                        paymentId: response.razorpay_payment_id || "",
                        orderId: response.razorpay_order_id || "",
                        signature: response.razorpay_signature || "",
                        method
                    });
                }
            };

            try {
                const rzp = new Razorpay(options);
                rzp.on("payment.failed", (event) => {
                    const message = event?.error?.description || "Payment failed";
                    reject(new Error(message));
                });
                rzp.open();
            } catch (error) {
                reject(error);
            }
        });
    },

    updateConnectionStatus: function () {
        const statusEl = document.getElementById("backendStatus");
        if (!statusEl) return;

        const label = statusEl.querySelector("span");
        statusEl.classList.remove("connected", "local");

        if (this.useSupabase) {
            statusEl.classList.add("connected");
            if (label) label.textContent = "Supabase Connected";
        } else {
            statusEl.classList.add("local");
            if (label) {
                label.textContent = this.connectionIssue ? `Local Mode (${this.connectionIssue})` : "Local Mode";
            }
        }
    },

    setUserFromAuth: function (authUser) {
        if (!authUser) return;
        const metadata = authUser.user_metadata || {};
        this.currentUser = {
            id: authUser.id,
            email: authUser.email || "",
            name: metadata.name || authUser.email?.split("@")[0] || "User",
            mobile: metadata.mobile || "",
            registrationDate: authUser.created_at
        };
    },

    // Load data from localStorage
    loadFromStorage: async function () {
        try {
            const user = localStorage.getItem("erodeBusPassUser");
            const apps = localStorage.getItem("erodeBusPassApplications");
            const pass = localStorage.getItem("erodeBusPassPasses");
            const notif = localStorage.getItem("erodeBusPassNotifications");
            const staff = localStorage.getItem("erodeBusPassStaff");

            if (user) this.currentUser = JSON.parse(user);
            if (apps) this.applications = JSON.parse(apps);
            if (pass) this.passes = JSON.parse(pass);
            if (notif) this.notifications = JSON.parse(notif);
            if (staff) this.currentStaffUser = JSON.parse(staff);

            if (this.useSupabase) {
                const { data, error } = await this.supabase.auth.getSession();
                if (error) throw error;

                const sessionUser = data?.session?.user;
                if (sessionUser) {
                    this.setUserFromAuth(sessionUser);
                    await this.loadRemoteUserData();
                }
            }
        } catch (error) {
            console.error("Error loading from storage:", error);
            this.resetStorage();
        }
    },

    // Save data to localStorage
    saveToStorage: function () {
        try {
            if (this.currentUser) {
                localStorage.setItem("erodeBusPassUser", JSON.stringify(this.currentUser));
            } else {
                localStorage.removeItem("erodeBusPassUser");
            }
            localStorage.setItem("erodeBusPassApplications", JSON.stringify(this.applications));
            localStorage.setItem("erodeBusPassPasses", JSON.stringify(this.passes));
            localStorage.setItem("erodeBusPassNotifications", JSON.stringify(this.notifications));
            if (this.currentStaffUser) {
                localStorage.setItem("erodeBusPassStaff", JSON.stringify(this.currentStaffUser));
            } else {
                localStorage.removeItem("erodeBusPassStaff");
            }
        } catch (error) {
            console.error("Error saving to storage:", error);
            this.showToast("Error saving data", "error");
        }
    },

    // Reset storage
    resetStorage: function () {
        localStorage.removeItem("erodeBusPassUser");
        localStorage.removeItem("erodeBusPassApplications");
        localStorage.removeItem("erodeBusPassPasses");
        localStorage.removeItem("erodeBusPassNotifications");
        localStorage.removeItem("erodeBusPassStaff");
        this.applications = [];
        this.passes = [];
        this.notifications = [];
        this.currentUser = null;
        this.currentStaffUser = null;
    },

    // Remove legacy demo records so users don't get auto-created passes/applications.
    removeSeedData: function () {
        const demoAppIds = new Set(["TNSTC-001", "TNSTC-002"]);
        const demoEmails = new Set(["demo@example.com", "priya@email.com"]);
        const demoPassNumbers = new Set(["TNSTC-ER-2024-001", "TNSTC-ER-2023-456"]);

        this.applications = this.applications.filter((app) => {
            if (demoAppIds.has(app.id)) return false;
            if (demoEmails.has((app.userId || "").toLowerCase())) return false;
            return true;
        });

        this.passes = this.passes.filter((pass) => {
            if (demoPassNumbers.has(pass.passNumber)) return false;
            if (demoEmails.has((pass.userId || "").toLowerCase())) return false;
            return true;
        });

        this.notifications = this.notifications.filter((notification) => {
            const message = (notification.message || "").toLowerCase();
            if (message.includes("welcome to erode smart bus pass system")) return false;
            if (message.includes("tnstc-er-2024-001 has been approved")) return false;
            return true;
        });

        this.saveToStorage();
    },

    loadRemoteUserData: async function () {
        if (!this.useSupabase || !this.currentUser?.id) return;

        try {
            const [{ data: profileRows, error: profileError }, { data: appRows, error: appError }, { data: passRows, error: passError }, { data: notifRows, error: notifError }] = await Promise.all([
                this.supabase.from("profiles").select("*").eq("id", this.currentUser.id).limit(1),
                this.supabase.from("applications").select("*").eq("user_id", this.currentUser.id).order("created_at", { ascending: false }),
                this.supabase.from("passes").select("*").eq("user_id", this.currentUser.id).order("created_at", { ascending: false }),
                this.supabase.from("notifications").select("*").eq("user_id", this.currentUser.id).order("timestamp", { ascending: false })
            ]);

            if (profileError) throw profileError;
            if (appError) throw appError;
            if (passError) throw passError;
            if (notifError) throw notifError;

            const profile = profileRows?.[0];
            if (profile) {
                this.currentUser = {
                    ...this.currentUser,
                    name: profile.name || this.currentUser.name,
                    email: profile.email || this.currentUser.email,
                    mobile: profile.mobile || this.currentUser.mobile
                };
            }

            this.applications = (appRows || []).map((row) => ({
                id: row.id,
                name: row.name,
                email: row.user_email,
                mobile: row.mobile,
                dob: row.dob,
                gender: row.gender,
                address: row.address,
                passType: row.pass_type,
                fromRoute: row.from_route,
                toRoute: row.to_route,
                validity: row.validity?.toString() || "30",
                validityText: row.validity_text,
                status: row.status,
                appliedDate: row.applied_date,
                updatedDate: row.updated_date,
                amount: row.amount,
                passNumber: row.pass_number,
                paymentStatus: row.payment_status,
                paymentMethod: row.payment_method,
                documents: row.documents || {},
                userId: row.user_email
            }));

            this.passes = (passRows || []).map((row) => ({
                passNumber: row.pass_number,
                name: row.name,
                passType: row.pass_type,
                route: row.route,
                issueDate: row.issue_date,
                expiryDate: row.expiry_date,
                status: row.status,
                qrCode: row.qr_code,
                applicationId: row.application_id,
                userId: row.user_email
            }));

            this.notifications = (notifRows || []).map((row) => ({
                id: row.id,
                type: row.type,
                message: row.message,
                timestamp: row.timestamp,
                read: row.read
            }));

            this.saveToStorage();
        } catch (error) {
            console.error("Failed to load remote user data:", error);
            this.showToast("Unable to sync from server. Using local data.", "warning");
        }
    },

    upsertProfileToSupabase: async function () {
        if (!this.useSupabase || !this.currentUser?.id) return;

        const payload = {
            id: this.currentUser.id,
            name: this.currentUser.name,
            email: this.currentUser.email,
            mobile: this.currentUser.mobile,
            updated_at: new Date().toISOString()
        };

        const { error } = await this.supabase.from("profiles").upsert(payload, { onConflict: "id" });
        if (error) throw error;
    },

    upsertApplicationToSupabase: async function (application) {
        if (!this.useSupabase || !this.currentUser?.id || !application) return;

        const payload = {
            id: application.id,
            user_id: this.currentUser.id,
            user_email: application.email || this.currentUser.email,
            name: application.name,
            mobile: application.mobile,
            dob: application.dob,
            gender: application.gender,
            address: application.address,
            pass_type: application.passType,
            from_route: application.fromRoute,
            to_route: application.toRoute,
            validity: parseInt(application.validity || "30", 10),
            validity_text: application.validityText,
            status: application.status,
            applied_date: application.appliedDate,
            updated_date: application.updatedDate,
            amount: application.amount,
            payment_status: application.paymentStatus,
            payment_method: application.paymentMethod,
            documents: application.documents || {},
            pass_number: application.passNumber || null
        };

        const { error } = await this.supabase.from("applications").upsert(payload, { onConflict: "id" });
        if (error) throw error;
    },

    upsertPassToSupabase: async function (pass) {
        if (!this.useSupabase || !this.currentUser?.id || !pass?.passNumber) return;

        const payload = {
            pass_number: pass.passNumber,
            user_id: this.currentUser.id,
            user_email: pass.userId || this.currentUser.email,
            name: pass.name,
            pass_type: pass.passType,
            route: pass.route,
            issue_date: pass.issueDate,
            expiry_date: pass.expiryDate,
            status: pass.status,
            qr_code: pass.qrCode,
            application_id: pass.applicationId || null,
            updated_at: new Date().toISOString()
        };

        const { error } = await this.supabase.from("passes").upsert(payload, { onConflict: "pass_number" });
        if (error) throw error;
    },

    insertNotificationToSupabase: async function (notification) {
        if (!this.useSupabase || !this.currentUser?.id || !notification) return;

        const payload = {
            user_id: this.currentUser.id,
            type: notification.type,
            message: notification.message,
            read: !!notification.read,
            timestamp: notification.timestamp || new Date().toISOString()
        };

        const { error } = await this.supabase.from("notifications").insert(payload);
        if (error) throw error;
    },

    markNotificationReadInSupabase: async function (notificationId) {
        if (!this.useSupabase || !this.currentUser?.id || !notificationId) return;

        const { error } = await this.supabase
            .from("notifications")
            .update({ read: true })
            .eq("id", notificationId)
            .eq("user_id", this.currentUser.id);

        if (error) throw error;
    },

    markAllNotificationsReadInSupabase: async function () {
        if (!this.useSupabase || !this.currentUser?.id) return;

        const { error } = await this.supabase
            .from("notifications")
            .update({ read: true })
            .eq("user_id", this.currentUser.id)
            .eq("read", false);

        if (error) throw error;
    },

    findApplicationInSupabase: async function ({ appId, mobile }) {
        if (!this.useSupabase || !this.currentUser?.id) return null;

        let query = this.supabase.from("applications").select("*").eq("user_id", this.currentUser.id);
        if (appId) query = query.eq("id", appId);
        if (!appId && mobile) query = query.eq("mobile", mobile);

        const { data, error } = await query.limit(1);
        if (error) throw error;

        const row = data?.[0];
        if (!row) return null;

        return {
            id: row.id,
            name: row.name,
            email: row.user_email,
            mobile: row.mobile,
            dob: row.dob,
            gender: row.gender,
            address: row.address,
            passType: row.pass_type,
            fromRoute: row.from_route,
            toRoute: row.to_route,
            validity: row.validity?.toString() || "30",
            validityText: row.validity_text,
            status: row.status,
            appliedDate: row.applied_date,
            updatedDate: row.updated_date,
            amount: row.amount,
            passNumber: row.pass_number,
            paymentStatus: row.payment_status,
            paymentMethod: row.payment_method,
            documents: row.documents || {},
            userId: row.user_email
        };
    },

    findPassInSupabase: async function ({ passNumber, mobile }) {
        if (!this.useSupabase || !this.currentUser?.id) return null;

        let query = this.supabase.from("passes").select("*").eq("user_id", this.currentUser.id);
        if (passNumber) query = query.eq("pass_number", passNumber);
        if (!passNumber && mobile) {
            query = query.ilike("user_email", `%${mobile}%`);
        }

        const { data, error } = await query.limit(1);
        if (error) throw error;

        const row = data?.[0];
        if (!row) return null;

        return {
            passNumber: row.pass_number,
            name: row.name,
            passType: row.pass_type,
            route: row.route,
            issueDate: row.issue_date,
            expiryDate: row.expiry_date,
            status: row.status,
            qrCode: row.qr_code,
            applicationId: row.application_id,
            userId: row.user_email
        };
    },

    uploadFileToSupabase: async function (file, type) {
        if (!this.useSupabase || !this.currentUser?.id) return null;

        const safeName = file.name.replace(/[^a-zA-Z0-9.\-_]/g, "_");
        const filePath = `${this.currentUser.id}/${Date.now()}-${type}-${safeName}`;

        const { error } = await this.supabase.storage
            .from("documents")
            .upload(filePath, file, { upsert: false, contentType: file.type });

        if (error) throw error;

        const { data } = this.supabase.storage.from("documents").getPublicUrl(filePath);
        return { filePath, publicUrl: data?.publicUrl || null };
    },

    // Kept for backward compatibility; no demo data is seeded now.
    generateInitialData: function () {
        return;
    },

    // ===== STAFF LOGIN FUNCTIONALITY (FIXED) =====
    initStaffLogin: function() {
        console.log("Initializing Staff Login...");
       
        const staffLoginBtn = document.getElementById('staffLoginBtn');
        if (staffLoginBtn) {
            staffLoginBtn.addEventListener('click', (e) => {
                e.preventDefault();
                console.log("Staff login button clicked");
                this.showModal('staffLoginModal');
                this.generateCaptcha('staff');
            });
        }
       
        const staffLoginForm = document.getElementById('staffLoginForm');
        if (staffLoginForm) {
            staffLoginForm.addEventListener('submit', (e) => {
                e.preventDefault();
                console.log("Staff login form submitted");
                this.handleStaffLogin();
            });
        }
       
        const closeStaffModal = document.getElementById('closeStaffModal');
        if (closeStaffModal) {
            closeStaffModal.addEventListener('click', () => {
                this.hideModal('staffLoginModal');
            });
        }
       
        const refreshStaffCaptcha = document.getElementById('refreshStaffCaptcha');
        if (refreshStaffCaptcha) {
            refreshStaffCaptcha.addEventListener('click', () => {
                this.generateCaptcha('staff');
            });
        }
       
        // Password toggle
        document.querySelectorAll('#staffLoginForm .password-toggle').forEach(btn => {
            btn.addEventListener('click', function() {
                const input = this.closest('.password-wrapper').querySelector('input');
                if (input.type === 'password') {
                    input.type = 'text';
                    this.innerHTML = '<i class="fas fa-eye-slash"></i>';
                } else {
                    input.type = 'password';
                    this.innerHTML = '<i class="fas fa-eye"></i>';
                }
            });
        });
    },

    handleStaffLogin: function() {
        const staffId = document.getElementById("staffId")?.value.trim() || "";
        const password = document.getElementById("staffPassword")?.value || "";
        const department = document.getElementById("staffDepartment")?.value || "";
        const captchaInput = document.getElementById("staffCaptchaInput")?.value.trim() || "";
        const expectedCaptcha = this.captchaCodes['staff'] || "";

        console.log("Staff login attempt:", { staffId, department });

        let isValid = true;

        if (!staffId) {
            this.showToast("Please enter Staff ID", "error");
            isValid = false;
        }

        if (!password) {
            this.showToast("Please enter password", "error");
            isValid = false;
        }

        if (!department) {
            this.showToast("Please select department", "error");
            isValid = false;
        }

        if (!captchaInput) {
            this.showToast("Please enter CAPTCHA", "error");
            isValid = false;
        }

        if (captchaInput !== expectedCaptcha) {
            this.showToast("Invalid CAPTCHA", "error");
            this.generateCaptcha('staff');
            isValid = false;
        }

        if (!isValid) return;

        // Check credentials
        const staffUser = this.staffUsers.find(
            user => user.staffId === staffId && user.password === password
        );

        if (staffUser && staffUser.department === department) {
            this.currentStaffUser = {
                ...staffUser,
                loginTime: new Date().toISOString()
            };
           
            this.saveToStorage();
            this.showToast("✅ Staff login successful! Welcome to TNSTC Staff Portal.", "success");
           
            this.addNotification("info", `Staff ${staffUser.name} logged in to ${department} department`);
           
            this.hideModal('staffLoginModal');
            this.showStaffDashboard();
        } else {
            this.showToast("❌ Invalid Staff ID or password", "error");
            this.generateCaptcha('staff');
        }
    },

    showStaffDashboard: function() {
        const staffPage = document.getElementById('staffDashboardPage');
        if (!staffPage || !this.currentStaffUser) return;

        const welcome = document.getElementById('staffWelcomeText');
        if (welcome) {
            welcome.textContent = `Welcome, ${this.currentStaffUser.name} (${this.getDepartmentName(this.currentStaffUser.department)})`;
        }

        const total = document.getElementById('staffTotalApplications');
        if (total) total.textContent = String(this.applications.length);

        const pending = document.getElementById('staffPendingApplications');
        if (pending) pending.textContent = String(this.applications.filter(app => app.status === 'pending').length);

        const approved = document.getElementById('staffApprovedApplications');
        if (approved) approved.textContent = String(this.applications.filter(app => app.status === 'approved').length);

        const activePasses = document.getElementById('staffActivePasses');
        if (activePasses) activePasses.textContent = String(this.passes.filter(p => p.status === 'active').length);

        this.renderStaffRecentApplications();

        document.querySelectorAll('.modal').forEach((modal) => {
            modal.style.display = 'none';
        });
        this.hideLoading();
        this.bindStaffDashboardButtonFallbacks();
        this.setupStaffDashboardEvents();
        this.navigateTo('staffDashboardPage');
    },

    renderStaffRecentApplications: function() {
        const tbody = document.getElementById('staffRecentApplicationsBody');
        if (!tbody) return;

        const recent = this.applications.slice(0, 5);
        tbody.innerHTML = recent.map(app => `
            <tr>
                <td>${app.id}</td>
                <td>${app.name}</td>
                <td>${app.passType}</td>
                <td><span class="status-badge ${app.status}">${app.status}</span></td>
                <td>
                    <button type="button" class="btn btn-sm btn-info" data-staff-action="view-application" data-app-id="${app.id}" onclick="AppState.viewApplication('${app.id}')">
                        <i class="fas fa-eye"></i>
                    </button>
                    ${app.status === 'pending' ? `
                        <button type="button" class="btn btn-sm btn-success" data-staff-action="approve-application" data-app-id="${app.id}" onclick="AppState.approveApplication('${app.id}')">
                            <i class="fas fa-check"></i>
                        </button>
                        <button type="button" class="btn btn-sm btn-danger" data-staff-action="reject-application" data-app-id="${app.id}" onclick="AppState.rejectApplication('${app.id}')">
                            <i class="fas fa-times"></i>
                        </button>
                    ` : ''}
                </td>
            </tr>
        `).join('');
    },

    bindStaffDashboardButtonFallbacks: function() {
        const reviewBtn = document.getElementById('reviewApplicationsBtn');
        if (reviewBtn) reviewBtn.onclick = () => this.showApplicationsReview();

        const generateBtn = document.getElementById('generatePassesBtn');
        if (generateBtn) generateBtn.onclick = () => this.showPassGeneration();

        const logoutBtn = document.getElementById('staffLogoutBtn');
        if (logoutBtn) logoutBtn.onclick = () => this.staffLogout();
    },

    getDepartmentName: function(dept) {
        const departments = {
            'administration': 'Administration',
            'verification': 'Document Verification',
            'finance': 'Finance & Accounts',
            'customer_service': 'Customer Service'
        };
        return departments[dept] || dept;
    },

    staffLogout: function() {
        this.currentStaffUser = null;
        this.saveToStorage();
        this.showToast("Staff logged out successfully", "success");
        const staffPage = document.getElementById('staffDashboardPage');
        if (staffPage) staffPage.remove();
        this.navigateTo('home');
    },

    setupStaffDashboardEvents: function() {
        if (this.staffDashboardEventsBound) return;

        const reviewBtn = document.getElementById('reviewApplicationsBtn');
        if (reviewBtn) {
            reviewBtn.addEventListener('click', () => {
                this.showApplicationsReview();
            });
        }
       
        const generateBtn = document.getElementById('generatePassesBtn');
        if (generateBtn) {
            generateBtn.addEventListener('click', () => {
                this.showPassGeneration();
            });
        }
       
        const logoutBtn = document.getElementById('staffLogoutBtn');
        if (logoutBtn) {
            logoutBtn.addEventListener('click', () => {
                this.staffLogout();
            });
        }

        const recentBody = document.getElementById('staffRecentApplicationsBody');
        if (recentBody) {
            recentBody.addEventListener('click', (e) => {
                const target = e.target.closest('[data-staff-action]');
                if (!target) return;
                const action = target.getAttribute('data-staff-action');
                const appId = target.getAttribute('data-app-id') || '';
                if (action === 'view-application') this.viewApplication(appId);
                if (action === 'approve-application') this.approveApplication(appId);
                if (action === 'reject-application') this.rejectApplication(appId);
            });
        }

        this.staffDashboardEventsBound = true;
    },

    viewApplication: function(appId) {
        const application = this.applications.find(app => app.id === appId);
        if (application) {
            const modalContent = `
                <h3><i class="fas fa-file-alt"></i> Application Details</h3>
                <div class="application-details">
                    <div class="detail-item"><label>ID:</label> <p>${application.id}</p></div>
                    <div class="detail-item"><label>Name:</label> <p>${application.name}</p></div>
                    <div class="detail-item"><label>Email:</label> <p>${application.email}</p></div>
                    <div class="detail-item"><label>Mobile:</label> <p>${application.mobile}</p></div>
                    <div class="detail-item"><label>Pass Type:</label> <p>${application.passType}</p></div>
                    <div class="detail-item"><label>Route:</label> <p>${application.fromRoute} to ${application.toRoute}</p></div>
                    <div class="detail-item"><label>Status:</label> <p><span class="status-badge ${application.status}">${application.status}</span></p></div>
                </div>
                <div class="text-center mt-3">
                    <button class="btn btn-outline" onclick="AppState.hideModal('customModal')">Close</button>
                </div>
            `;
            this.showCustomModal(modalContent);
        }
    },

    approveApplication: function(appId) {
        const application = this.applications.find(app => app.id === appId);
        if (application) {
            application.status = 'approved';
            application.updatedDate = new Date().toISOString().split('T')[0];
           
            this.createPassForApplication(application);
            this.saveToStorage();
           
            this.showToast(`✅ Application ${appId} approved successfully!`, "success");
            this.addNotification("success", `Your application ${appId} has been approved! Pass generated.`);
           
            this.refreshStaffDashboard();
        }
    },

    rejectApplication: function(appId) {
        const application = this.applications.find(app => app.id === appId);
        if (application) {
            application.status = 'rejected';
            application.updatedDate = new Date().toISOString().split('T')[0];
           
            this.saveToStorage();
            this.showToast(`Application ${appId} rejected`, "info");
            this.addNotification("warning", `Your application ${appId} has been rejected.`);
           
            this.refreshStaffDashboard();
        }
    },

    refreshStaffDashboard: function() {
        if (this.currentStaffUser) {
            this.showStaffDashboard();
        }
    },

    showApplicationsReview: function() {
        const pendingApps = this.applications.filter(app => app.status === 'pending');
       
        if (pendingApps.length === 0) {
            this.showToast("No pending applications to review", "info");
            return;
        }
       
        const modalContent = `
            <h3><i class="fas fa-file-alt"></i> Pending Applications Review</h3>
            <p class="text-muted">${pendingApps.length} applications pending review</p>
            <div class="applications-list">
                ${pendingApps.map(app => `
                    <div class="application-item">
                        <div class="app-info">
                            <h5>${app.name}</h5>
                            <p><strong>ID:</strong> ${app.id} | <strong>Type:</strong> ${app.passType}</p>
                            <p><strong>Route:</strong> ${app.fromRoute} to ${app.toRoute}</p>
                        </div>
                        <div class="app-actions">
                            <button class="btn btn-sm btn-success" onclick="AppState.approveApplication('${app.id}')">
                                <i class="fas fa-check"></i> Approve
                            </button>
                            <button class="btn btn-sm btn-danger" onclick="AppState.rejectApplication('${app.id}')">
                                <i class="fas fa-times"></i> Reject
                            </button>
                            <button class="btn btn-sm btn-info" onclick="AppState.viewApplication('${app.id}')">
                                <i class="fas fa-eye"></i> View
                            </button>
                        </div>
                    </div>
                `).join('')}
            </div>
            <div class="text-center mt-3">
                <button class="btn btn-outline" onclick="AppState.hideModal('customModal')">Close</button>
            </div>
        `;
       
        this.showCustomModal(modalContent);
    },

    showPassGeneration: function() {
        const approvedApps = this.applications.filter(app =>
            app.status === 'approved' && !this.passes.some(pass => pass.applicationId === app.id)
        );
       
        const modalContent = `
            <h3><i class="fas fa-id-card"></i> Pass Generation</h3>
            <p class="text-muted">${approvedApps.length} approved applications ready for pass generation</p>
           
            ${approvedApps.length === 0 ? `
                <div class="alert alert-info">
                    <i class="fas fa-info-circle"></i> No approved applications pending pass generation.
                </div>
            ` : `
                <div class="pass-generation-list">
                    ${approvedApps.map(app => `
                        <div class="pass-gen-item">
                            <div class="pass-info">
                                <h5>${app.name}</h5>
                                <p><strong>ID:</strong> ${app.id} | <strong>Type:</strong> ${app.passType}</p>
                            </div>
                            <div class="pass-actions">
                                <button class="btn btn-sm btn-success" onclick="AppState.generatePass('${app.id}')">
                                    <i class="fas fa-id-card"></i> Generate Pass
                                </button>
                            </div>
                        </div>
                    `).join('')}
                </div>
            `}
           
            <div class="text-center mt-3">
                <button class="btn btn-outline" onclick="AppState.hideModal('customModal')">Close</button>
            </div>
        `;
       
        this.showCustomModal(modalContent);
    },

    generatePass: function(appId) {
        const application = this.applications.find(app => app.id === appId);
        if (application && application.status === 'approved') {
            this.createPassForApplication(application);
            this.showToast(`✅ Pass generated successfully for ${appId}`, "success");
            this.hideModal('customModal');
        }
    },

    showCustomModal: function(content) {
        const existingModal = document.getElementById('customModal');
        if (existingModal) existingModal.remove();
       
        const modal = document.createElement('div');
        modal.id = 'customModal';
        modal.className = 'modal';
        modal.style.display = 'flex';
        modal.innerHTML = `<div class="modal-content" style="max-width: 600px;">${content}</div>`;
       
        document.body.appendChild(modal);
       
        modal.addEventListener('click', (e) => {
            if (e.target === modal) this.hideModal('customModal');
        });
    },

    // ===== PROFESSIONAL LOGIN FUNCTIONS =====
    initProfessionalLogin: function() {
        console.log("Initializing Professional Login...");
       
        document.querySelectorAll('.form-switch-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const form = btn.dataset.form;
                this.switchForm(form);
            });
        });

        document.querySelectorAll('.switch-form').forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                const form = link.dataset.form;
                this.switchForm(form);
            });
        });

        const loginForm = document.getElementById('loginForm');
        if (loginForm) {
            loginForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.handleProfessionalLogin();
            });
        }

        const registerForm = document.getElementById('registerForm');
        if (registerForm) {
            registerForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.handleProfessionalRegister();
            });
        }

        document.querySelectorAll('.professional-form .password-toggle').forEach(btn => {
            btn.addEventListener('click', function() {
                const input = this.closest('.password-wrapper').querySelector('input');
                input.type = input.type === 'password' ? 'text' : 'password';
                this.innerHTML = input.type === 'password' ? '<i class="fas fa-eye"></i>' : '<i class="fas fa-eye-slash"></i>';
            });
        });

        const passwordInput = document.getElementById('regPassword');
        if (passwordInput) {
            passwordInput.addEventListener('input', (e) => {
                this.updatePasswordStrength(e.target.value);
            });
        }
       
        const forgotPasswordLink = document.getElementById('forgotPasswordLink');
        if (forgotPasswordLink) {
            forgotPasswordLink.addEventListener('click', (e) => {
                e.preventDefault();
                this.showModal('forgotPasswordModal');
                this.generateCaptcha('reset');
            });
        }
    },

    switchForm: function(form) {
        document.querySelectorAll('.form-switch-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.form === form);
        });
       
        document.querySelectorAll('.form-container').forEach(container => {
            container.classList.toggle('active', container.id === `${form}FormContainer`);
        });
    },

    handleProfessionalLogin: async function() {
        const email = (document.getElementById("loginEmail")?.value.trim() || "").toLowerCase();
        const password = document.getElementById("loginPassword")?.value || "";

        let isValid = true;

        if (!this.validateEmail(email)) {
            this.showProfessionalError("loginEmail", "Please enter a valid email address");
            isValid = false;
        }

        if (!password || password.length < 6) {
            this.showProfessionalError("loginPassword", "Password must be at least 6 characters");
            isValid = false;
        }

        if (!isValid) return;

        try {
            if (this.useSupabase) {
                const { data, error } = await this.supabase.auth.signInWithPassword({ email, password });
                if (error) throw error;

                if (!data?.user) {
                    throw new Error("Login failed. No user returned from Supabase.");
                }

                this.setUserFromAuth(data.user);
                await this.loadRemoteUserData();
                this.saveToStorage();

                this.showToast("✅ Login successful! Welcome back.", "success");
                this.addNotification("success", `Welcome back, ${this.currentUser.name}!`);
                this.navigateTo("home");
                this.updateUI();
                return;
            }

            const demoUsers = [
                { email: "demo@example.com", password: "demo123", name: "Demo User" },
                { email: "student@example.com", password: "student123", name: "Student User" },
                { email: "senior@example.com", password: "senior123", name: "Senior User" }
            ];

            const user = demoUsers.find(u => u.email === email && u.password === password);

            if (user) {
                this.currentUser = {
                    name: user.name,
                    email: email,
                    mobile: "9876543210",
                    id: Date.now().toString()
                };
                this.saveToStorage();

                this.showToast("✅ Login successful! Welcome back.", "success");
                this.addNotification("success", `Welcome back, ${user.name}!`);
                this.navigateTo("home");
                this.updateUI();
            } else {
                this.showProfessionalError("loginPassword", "Invalid email or password");
                this.showToast("❌ Login failed. Please check your credentials.", "error");
            }
        } catch (error) {
            const rawMessage = error?.message || "Invalid email or password";
            const message = rawMessage.toLowerCase();

            if (message.includes("email not confirmed") || message.includes("email_not_confirmed")) {
                this.showProfessionalError("loginEmail", "Email not verified. Check your inbox and verify first.");
                this.showToast("Please verify your email in Supabase Auth before signing in.", "warning");
                return;
            }

            if (message.includes("invalid login credentials") || message.includes("invalid email or password")) {
                this.showProfessionalError("loginPassword", "Invalid email or password");
                this.showToast("❌ Invalid email or password.", "error");
                return;
            }

            if (message.includes("failed to fetch") || message.includes("network")) {
                this.showProfessionalError("loginEmail", "Unable to reach Supabase. Check internet and try again.");
                this.showToast("⚠️ Network issue while connecting to Supabase.", "warning");
                return;
            }

            this.showProfessionalError("loginPassword", rawMessage);
            this.showToast(rawMessage, "error");
        }
    },

    handleProfessionalRegister: async function() {
        const name = this.sanitizeInput(document.getElementById("regName")?.value.trim() || "");
        const email = (document.getElementById("regEmail")?.value.trim() || "").toLowerCase();
        const mobile = document.getElementById("regMobile")?.value.trim() || "";
        const password = document.getElementById("regPassword")?.value || "";
        const confirmPassword = document.getElementById("regConfirmPassword")?.value || "";

        let isValid = true;

        if (!name || name.length < 3) {
            this.showProfessionalError("regName", "Name must be at least 3 characters");
            isValid = false;
        }

        if (!this.validateEmail(email)) {
            this.showProfessionalError("regEmail", "Please enter a valid email address");
            isValid = false;
        }

        if (!this.validateMobile(mobile)) {
            this.showProfessionalError("regMobile", "Please enter a valid 10-digit mobile number");
            isValid = false;
        }

        if (!this.validatePassword(password)) {
            this.showProfessionalError("regPassword", "Password must be at least 8 characters with letters and numbers");
            isValid = false;
        }

        if (password !== confirmPassword) {
            this.showProfessionalError("regConfirmPassword", "Passwords do not match");
            isValid = false;
        }

        const termsCheckbox = document.getElementById("regTerms");
        if (!termsCheckbox || !termsCheckbox.checked) {
            this.showToast("You must agree to the terms and conditions", "error");
            isValid = false;
        }

        if (!isValid) return;

        try {
            if (this.useSupabase) {
                const { data, error } = await this.supabase.auth.signUp({
                    email,
                    password,
                    options: { data: { name, mobile } }
                });

                if (error) throw error;

                if (!data.session) {
                    this.showToast("✅ Registration successful in Supabase Auth. Verify email, then login.", "success");
                    this.switchForm("login");
                    return;
                }

                if (data.user) {
                    this.setUserFromAuth(data.user);
                    this.currentUser.name = name;
                    this.currentUser.mobile = mobile;
                    await this.upsertProfileToSupabase();
                    await this.loadRemoteUserData();
                }

                this.saveToStorage();
                this.showToast("✅ Registration successful! Welcome to TNSTC Smart Bus Pass.", "success");
                this.addNotification("success", `Welcome to Erode Smart Bus Pass System, ${name}!`);
                this.navigateTo("home");
                this.updateUI();
                return;
            }

            this.completeLocalRegistration({ name, email, mobile });
        } catch (error) {
            const rawMessage = error?.message || "Registration failed";
            const message = rawMessage.toLowerCase();

            if (message.includes("user already registered")) {
                this.showProfessionalError("regEmail", "Email is already registered. Please login instead.");
                this.showToast("Email already registered. Please use Login.", "warning");
                this.switchForm("login");
                return;
            }

            this.showToast(rawMessage, "error");
        }
    },

    completeLocalRegistration: function({ name, email, mobile }) {
        this.currentUser = {
            name,
            email,
            mobile,
            id: Date.now().toString(),
            registrationDate: new Date().toISOString()
        };
        this.saveToStorage();

        this.showToast("✅ Registration successful! Welcome to TNSTC Smart Bus Pass.", "success");
        this.addNotification("success", `Welcome to Erode Smart Bus Pass System, ${name}!`);
        this.navigateTo("home");
        this.updateUI();
    },

    showProfessionalError: function(fieldId, message) {
        const field = document.getElementById(fieldId);
        if (field) {
            const parent = field.closest('.form-group');
            let errorMsg = parent.querySelector('.professional-error');
            if (!errorMsg) {
                errorMsg = document.createElement('div');
                errorMsg.className = 'professional-error';
                parent.appendChild(errorMsg);
            }
            errorMsg.textContent = message;
            errorMsg.style.display = 'block';
            field.style.borderBottomColor = 'var(--danger-color)';
           
            setTimeout(() => {
                errorMsg.style.display = 'none';
                field.style.borderBottomColor = '';
            }, 5000);
        }
    },

    updatePasswordStrength: function(password) {
        const strengthBar = document.querySelector('.strength-bar');
        if (!strengthBar) return;
       
        const strength = this.calculatePasswordStrength(password);
        strengthBar.style.width = `${strength}%`;
       
        if (strength < 40) strengthBar.style.background = '#dc3545';
        else if (strength < 70) strengthBar.style.background = '#ffc107';
        else strengthBar.style.background = '#28a745';
    },

    // ===== RENEW PASS FUNCTIONALITY =====
    initRenewPass: function() {
        console.log("Initializing Renew Pass functionality...");
       
        const findPassBtn = document.getElementById("findPassBtn");
        if (findPassBtn) {
            findPassBtn.addEventListener("click", () => {
                this.findPassForRenewal();
            });
        }
       
        document.querySelectorAll(".select-renewal-btn").forEach(btn => {
            btn.addEventListener("click", (e) => {
                const card = e.target.closest(".renewal-option-card");
                const period = card.dataset.period;
                this.selectRenewalOption(period);
            });
        });
       
        document.querySelectorAll(".payment-method-renewal").forEach(method => {
            method.addEventListener("click", () => {
                this.selectRenewalPaymentMethod(method.dataset.method);
            });
        });
       
        const processPaymentBtn = document.getElementById("processRenewalPayment");
        if (processPaymentBtn) {
            processPaymentBtn.addEventListener("click", () => {
                this.processRenewalPayment();
            });
        }
       
        const goBackBtn = document.getElementById("goBackToOptions");
        if (goBackBtn) {
            goBackBtn.addEventListener("click", () => {
                this.showRenewalStep(2);
            });
        }
       
        const downloadBtn = document.getElementById("downloadRenewedPass");
        if (downloadBtn) {
            downloadBtn.addEventListener("click", () => {
                this.downloadRenewedPass();
            });
        }
       
        const viewPassBtn = document.getElementById("viewMyPass");
        if (viewPassBtn) {
            viewPassBtn.addEventListener("click", () => {
                this.navigateTo("pass");
            });
        }
       
        const newRenewalBtn = document.getElementById("newRenewalBtn");
        if (newRenewalBtn) {
            newRenewalBtn.addEventListener("click", () => {
                this.resetRenewalForm();
            });
        }
       
        const renewFromPassBtn = document.getElementById("renewFromPassBtn");
        if (renewFromPassBtn) {
            renewFromPassBtn.addEventListener("click", () => {
                this.navigateTo("renew");
                if (this.currentUser && this.passes.length > 0) {
                    const activePass = this.passes.find(p => p.userId === this.currentUser.email && p.status === 'active');
                    if (activePass) {
                        setTimeout(() => {
                            document.getElementById("renewPassNumber").value = activePass.passNumber;
                            this.findPassForRenewal();
                        }, 100);
                    }
                }
            });
        }
    },

    findPassForRenewal: async function() {
        const passNumber = document.getElementById("renewPassNumber")?.value.trim() || "";
        const mobile = document.getElementById("renewMobileNumber")?.value.trim() || "";
       
        if (!passNumber && !mobile) {
            this.showToast("Please enter Pass Number or Mobile Number", "error");
            return;
        }
       
        this.showLoading();
       
        setTimeout(async () => {
            this.hideLoading();
           
            let pass;
            if (passNumber) {
                pass = this.passes.find(p => p.passNumber === passNumber);
            } else {
                pass = this.passes.find(p => p.mobile === mobile || p.userId?.includes(mobile));
            }

            if (!pass && this.useSupabase) {
                try {
                    pass = await this.findPassInSupabase({ passNumber, mobile });
                    if (pass) {
                        const existingIndex = this.passes.findIndex((p) => p.passNumber === pass.passNumber);
                        if (existingIndex === -1) this.passes.push(pass);
                    }
                } catch (error) {
                    console.error("Failed to fetch pass from Supabase:", error);
                }
            }
           
            if (pass) {
                const expiryDate = new Date(pass.expiryDate);
                const today = new Date();
                const daysToExpiry = Math.ceil((expiryDate - today) / (1000 * 60 * 60 * 24));
               
                if (daysToExpiry < -7) {
                    this.showToast("This pass cannot be renewed. Please apply for a new pass.", "error");
                    return;
                }
               
                this.displayPassForRenewal(pass);
                this.showRenewalStep(2);
                this.updateRenewalSummary();
            } else {
                this.showToast("No pass found with the provided details", "error");
            }
        }, 1500);
    },

    displayPassForRenewal: function(pass) {
        document.getElementById("renewDisplayPassNumber").textContent = pass.passNumber || "-";
        document.getElementById("renewDisplayName").textContent = pass.name || "-";
        document.getElementById("renewDisplayType").textContent = pass.passType || "-";
        document.getElementById("renewDisplayRoute").textContent = pass.route || "-";
        document.getElementById("renewDisplayIssueDate").textContent = this.formatDate(pass.issueDate) || "-";
        document.getElementById("renewDisplayExpiryDate").textContent = this.formatDate(pass.expiryDate) || "-";
       
        const expiry = new Date(pass.expiryDate);
        const today = new Date();
        const daysRemaining = Math.ceil((expiry - today) / (1000 * 60 * 60 * 24));
       
        let daysText = "";
        let status = "";
       
        if (daysRemaining > 0) {
            daysText = `${daysRemaining} days remaining`;
            status = "active";
        } else if (daysRemaining === 0) {
            daysText = "Expires today";
            status = "expiring";
        } else if (daysRemaining >= -7) {
            daysText = `Expired ${Math.abs(daysRemaining)} days ago (Grace period)`;
            status = "grace";
        } else {
            daysText = `Expired ${Math.abs(daysRemaining)} days ago`;
            status = "expired";
        }
       
        document.getElementById("renewDisplayDaysRemaining").textContent = daysText;
       
        const daysElement = document.getElementById("renewDisplayDaysRemaining");
        if (daysElement) {
            daysElement.className = status === "active" ? "text-success font-weight-bold" :
                                   status === "expiring" ? "text-warning font-weight-bold" :
                                   "text-danger font-weight-bold";
        }
       
        const statusBadge = document.getElementById("renewPassStatus");
        if (statusBadge) {
            statusBadge.textContent = status === "active" ? "Active" :
                                     status === "expiring" ? "Expiring Today" :
                                     status === "grace" ? "Grace Period" : "Expired";
            statusBadge.className = `status-badge ${status}`;
        }
       
        this.currentRenewalPass = pass;
    },

    selectRenewalOption: function(period) {
        this.selectedRenewalOption = period;
       
        document.querySelectorAll(".renewal-option-card").forEach(card => {
            if (card.dataset.period === period) {
                card.style.borderColor = "var(--tnstc-blue)";
                card.style.backgroundColor = "rgba(0, 51, 102, 0.05)";
            } else {
                card.style.borderColor = "";
                card.style.backgroundColor = "";
            }
        });
       
        this.updateRenewalSummary();
        this.showRenewalStep(3);
    },

    updateRenewalSummary: function() {
        if (!this.selectedRenewalOption || !this.currentRenewalPass) return;
       
        const period = parseInt(this.selectedRenewalOption);
        const currentExpiry = new Date(this.currentRenewalPass.expiryDate);
       
        const renewalAmounts = { 30: 900, 90: 2500, 180: 4800 };
       
        const today = new Date();
        const daysSinceExpiry = Math.floor((today - currentExpiry) / (1000 * 60 * 60 * 24));
        let lateFee = 0;
       
        if (daysSinceExpiry > 7) lateFee = 100;
       
        const baseAmount = renewalAmounts[period] || 0;
        const totalAmount = baseAmount + lateFee;
       
        const newExpiry = new Date(currentExpiry);
        if (daysSinceExpiry > 0) {
            newExpiry.setDate(newExpiry.getDate() + daysSinceExpiry + period);
        } else {
            newExpiry.setDate(newExpiry.getDate() + period);
        }
       
        const periodText = period === 30 ? "1 Month" : period === 90 ? "3 Months" : "6 Months";
       
        document.getElementById("summaryPeriod").textContent = periodText;
        document.getElementById("summaryAmount").textContent = `₹${baseAmount}`;
        document.getElementById("summaryCurrentExpiry").textContent = this.formatDate(currentExpiry);
        document.getElementById("summaryNewExpiry").textContent = this.formatDate(newExpiry);
        document.getElementById("summaryTotal").textContent = `₹${totalAmount}`;
        document.getElementById("paymentTotalAmount").textContent = totalAmount;
       
        const summaryDetails = document.querySelector(".summary-details");
        const existingLateFee = document.getElementById("lateFeeRow");
       
        if (lateFee > 0) {
            if (existingLateFee) existingLateFee.remove();
           
            const lateFeeRow = document.createElement("div");
            lateFeeRow.className = "summary-row";
            lateFeeRow.id = "lateFeeRow";
            lateFeeRow.innerHTML = `
                <span style="color: var(--danger-color);">Late Renewal Fee:</span>
                <strong style="color: var(--danger-color);">₹${lateFee}</strong>
            `;
           
            const totalRow = document.querySelector(".summary-row.total");
            if (summaryDetails && totalRow) {
                summaryDetails.insertBefore(lateFeeRow, totalRow);
            }
        } else if (existingLateFee) {
            existingLateFee.remove();
        }
       
        this.renewalData = { period, periodText, baseAmount, lateFee, totalAmount, newExpiry };
    },

    selectRenewalPaymentMethod: function(method) {
        this.selectedRenewalPaymentMethod = method;
       
        document.querySelectorAll(".payment-method-renewal").forEach(el => {
            el.classList.toggle("active", el.dataset.method === method);
        });
    },

    processRenewalPayment: async function() {
        if (!this.selectedRenewalOption) {
            this.showToast("Please select a renewal option", "error");
            return;
        }
       
        if (!this.selectedRenewalPaymentMethod) {
            this.showToast("Please select a payment method", "error");
            return;
        }

        if (!this.renewalData?.totalAmount) {
            this.showToast("Unable to determine renewal amount", "error");
            return;
        }

        try {
            const paymentMeta = await this.openRazorpayCheckout({
                amountInRupees: this.renewalData.totalAmount,
                method: this.selectedRenewalPaymentMethod,
                description: `Renewal Payment - ${this.currentRenewalPass?.passNumber || "TNSTC Pass"}`,
                prefill: {
                    name: this.currentRenewalPass?.name || this.currentUser?.name || "",
                    email: this.currentUser?.email || "",
                    contact: this.currentUser?.mobile || ""
                },
                notes: {
                    flow: "renewal",
                    passNumber: this.currentRenewalPass?.passNumber || ""
                }
            });

            await this.completeRenewalPayment(paymentMeta);
        } catch (error) {
            this.showToast(error.message || "Payment was not completed", "error");
        }
    },

    completeRenewalPayment: async function(paymentMeta) {
        const passIndex = this.passes.findIndex(p => p.passNumber === this.currentRenewalPass?.passNumber);
       
        if (passIndex !== -1) {
            this.passes[passIndex].expiryDate = this.renewalData.newExpiry.toISOString().split('T')[0];
            this.passes[passIndex].status = "active";
           
            const renewalRecord = {
                passNumber: this.currentRenewalPass.passNumber,
                renewalDate: new Date().toISOString().split('T')[0],
                period: this.renewalData.periodText,
                amount: this.renewalData.totalAmount,
                transactionId: paymentMeta?.paymentId || `TXN${Date.now().toString().substring(8)}`,
                paymentMethod: this.selectedRenewalPaymentMethod
            };
           
            this.saveToStorage();

            if (this.useSupabase) {
                try {
                    await this.upsertPassToSupabase(this.passes[passIndex]);
                } catch (error) {
                    console.error("Failed to sync renewed pass:", error);
                    this.showToast("Pass renewed, but server sync failed.", "warning");
                }
            }

            this.updateRenewalSuccessPage(renewalRecord);
            this.showRenewalStep(4);
           
            this.addNotification("success", `Your pass ${this.currentRenewalPass.passNumber} has been renewed successfully.`);
            this.showToast("✅ Pass renewed successfully!", "success");
        }
    },

    updateRenewalSuccessPage: function(renewalRecord) {
        document.getElementById("successPassNumber").textContent = this.currentRenewalPass?.passNumber || "-";
        document.getElementById("successRenewalPeriod").textContent = this.renewalData?.periodText || "-";
        document.getElementById("successAmount").textContent = `₹${this.renewalData?.totalAmount || "0"}`;
        document.getElementById("successNewExpiry").textContent = this.formatDate(this.renewalData?.newExpiry) || "-";
        document.getElementById("successTransactionId").textContent = renewalRecord?.transactionId || "-";
    },

    showRenewalStep: function(step) {
        this.currentRenewalStep = step;
       
        ["renewStep1", "renewStep2", "renewStep3", "renewStep4"].forEach(stepId => {
            const element = document.getElementById(stepId);
            if (element) element.classList.add("hidden");
        });
       
        const currentStepElement = document.getElementById(`renewStep${step}`);
        if (currentStepElement) currentStepElement.classList.remove("hidden");
    },

    resetRenewalForm: function() {
        document.getElementById("renewPassNumber").value = "";
        document.getElementById("renewMobileNumber").value = "";
       
        this.selectedRenewalOption = null;
        this.currentRenewalPass = null;
        this.selectedRenewalPaymentMethod = "card";
        this.renewalData = null;
       
        document.querySelectorAll(".renewal-option-card").forEach(card => {
            card.style.borderColor = "";
            card.style.backgroundColor = "";
        });
       
        document.querySelectorAll(".payment-method-renewal").forEach(method => {
            method.classList.toggle("active", method.dataset.method === "card");
        });
       
        this.showRenewalStep(1);
    },

    downloadRenewedPass: function() {
        const passNumber = this.currentRenewalPass?.passNumber || "TNSTC-ER-2024-001";
       
        this.showToast("📥 Downloading renewed pass...", "info");
       
        setTimeout(() => {
            const passData = `
TNSTC ERODE - RENEWED BUS PASS
================================
Pass Number: ${passNumber}
Holder: ${this.currentRenewalPass?.name || "User"}
Type: ${this.currentRenewalPass?.passType || "Monthly Commuter Pass"}
New Expiry: ${this.formatDate(this.renewalData?.newExpiry)}
Status: Active (Renewed)
Renewal Date: ${new Date().toLocaleString()}
Transaction ID: ${document.getElementById("successTransactionId")?.textContent || "TXN-001"}
Amount Paid: ₹${this.renewalData?.totalAmount || "900"}
================================
            `;
           
            const blob = new Blob([passData], { type: 'text/plain' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `TNSTC-Renewed-${passNumber}.txt`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
           
            this.showToast("✅ Renewed pass downloaded successfully!", "success");
        }, 1500);
    },

    // ===== TRACK STATUS FUNCTIONALITY =====
    initTrackStatus: function() {
        console.log("Initializing Track Status functionality...");
       
        const trackBtn = document.getElementById("trackBtn");
        if (trackBtn) {
            trackBtn.addEventListener("click", () => {
                this.trackApplication();
            });
        }
       
        const refreshBtn = document.getElementById("refreshStatusBtn");
        if (refreshBtn) {
            refreshBtn.addEventListener("click", () => {
                this.trackApplication();
            });
        }
       
        const contactBtn = document.getElementById("contactSupportBtn");
        if (contactBtn) {
            contactBtn.addEventListener("click", () => {
                this.showToast("Support team will contact you shortly", "info");
            });
        }
    },

    trackApplication: async function() {
        const appId = document.getElementById("trackAppId")?.value.trim() || "";
        const mobile = document.getElementById("trackMobile")?.value.trim() || "";
       
        if (!appId && !mobile) {
            this.showToast("Please enter Application ID or Mobile Number", "error");
            return;
        }
       
        let application;
        if (appId) {
            application = this.applications.find(app => app.id === appId);
        } else {
            application = this.applications.find(app => app.mobile === mobile);
        }

        if (!application && this.useSupabase) {
            try {
                application = await this.findApplicationInSupabase({ appId, mobile });
                if (application) {
                    const index = this.applications.findIndex((app) => app.id === application.id);
                    if (index === -1) this.applications.push(application);
                    this.saveToStorage();
                }
            } catch (error) {
                console.error("Failed to fetch tracking data from Supabase:", error);
            }
        }
       
        if (application) {
            this.displayTrackingInfo(application);
        } else {
            document.getElementById("trackingResult").classList.add("hidden");
            document.getElementById("noAppFound").classList.remove("hidden");
        }
    },

    displayTrackingInfo: function(application) {
        document.getElementById("resultAppId").textContent = application.id || "-";
        document.getElementById("resultName").textContent = application.name || "-";
        document.getElementById("resultPassType").textContent = application.passType || "-";
        document.getElementById("resultRoute").textContent = `${application.fromRoute || ""} to ${application.toRoute || ""}`;
        document.getElementById("resultAppliedDate").textContent = this.formatDate(application.appliedDate) || "-";
        document.getElementById("resultUpdatedDate").textContent = this.formatDate(application.updatedDate) || "-";
        document.getElementById("resultPaymentStatus").textContent = application.paymentStatus === "paid" ? "Paid" : "Pending";
       
        const statusBadge = document.getElementById("statusBadge");
        if (statusBadge) {
            statusBadge.textContent = application.status === "approved" ? "Approved" :
                                     application.status === "pending" ? "Pending" :
                                     application.status === "rejected" ? "Rejected" : "Processing";
            statusBadge.className = `status-badge ${application.status}`;
        }
       
        const appliedDate = new Date(application.appliedDate);
        document.getElementById("step1Date").textContent = this.formatDate(appliedDate);
       
        const timelineSteps = document.querySelectorAll(".timeline-step");
       
        if (application.status === "approved") {
            const approvedDate = new Date(application.updatedDate);
            document.getElementById("step2Date").textContent = this.formatDate(approvedDate);
            document.getElementById("step3Date").textContent = this.formatDate(new Date(approvedDate.getTime() + 86400000));
            document.getElementById("step4Date").textContent = this.formatDate(new Date(approvedDate.getTime() + 172800000));
           
            timelineSteps.forEach((step, index) => {
                if (index <= 3) {
                    step.classList.add("completed");
                    step.classList.remove("active");
                }
            });
        } else if (application.status === "rejected") {
            document.getElementById("step2Date").textContent = this.formatDate(new Date(appliedDate.getTime() + 86400000));
           
            timelineSteps.forEach((step, index) => {
                if (index <= 1) step.classList.add("completed");
                if (index === 2) {
                    const icon = step.querySelector(".step-icon");
                    if (icon) icon.innerHTML = '<i class="fas fa-times"></i>';
                }
            });
        } else {
            const processingDate = new Date(appliedDate.getTime() + 86400000);
            document.getElementById("step2Date").textContent = this.formatDate(processingDate);
           
            timelineSteps.forEach((step, index) => {
                if (index === 0) {
                    step.classList.add("completed");
                    step.classList.remove("active");
                }
                if (index === 1) {
                    step.classList.add("active");
                    step.classList.remove("completed");
                }
                if (index > 1) step.classList.remove("completed", "active");
            });
        }
       
        document.getElementById("trackingResult").classList.remove("hidden");
        document.getElementById("noAppFound").classList.add("hidden");
    },

    // ===== APPLICATION FORM FUNCTIONS =====
    initApplicationForm: function() {
        console.log("Initializing application form");
       
        const photoFileInput = document.getElementById('photoFile');
        const idFileInput = document.getElementById('idFile');
       
        if (photoFileInput) {
            photoFileInput.addEventListener('change', (e) => {
                this.handleFileUpload(e, 'photo');
            });
        }
       
        if (idFileInput) {
            idFileInput.addEventListener('change', (e) => {
                this.handleFileUpload(e, 'idProof');
            });
        }
       
        const refreshCaptchaBtn = document.getElementById('refreshApplyCaptcha');
        if (refreshCaptchaBtn) {
            refreshCaptchaBtn.addEventListener('click', () => {
                this.generateCaptcha('apply');
            });
        }
       
        document.querySelectorAll(".next-step").forEach((btn) => {
            btn.addEventListener("click", (e) => {
                e.preventDefault();
                const nextStep = btn.dataset.next;
                this.nextStep(nextStep);
            });
        });

        document.querySelectorAll(".prev-step").forEach((btn) => {
            btn.addEventListener("click", (e) => {
                e.preventDefault();
                const prevStep = btn.dataset.prev;
                this.prevStep(prevStep);
            });
        });

        const passTypeSelect = document.getElementById("appPassType");
        const validitySelect = document.getElementById("appValidity");
       
        if (passTypeSelect) passTypeSelect.addEventListener("change", () => this.calculateFare());
        if (validitySelect) validitySelect.addEventListener("change", () => this.calculateFare());

        document.querySelectorAll(".payment-method").forEach((method) => {
            method.addEventListener("click", () => {
                const methodType = method.dataset.method;
                this.selectPaymentMethod(methodType);
            });
        });

        const processPaymentBtn = document.getElementById("processPaymentBtn");
        if (processPaymentBtn) {
            processPaymentBtn.addEventListener("click", (e) => {
                e.preventDefault();
                this.processPayment();
            });
        }

        const trackThisAppBtn = document.getElementById("trackThisAppBtn");
        if (trackThisAppBtn) {
            trackThisAppBtn.addEventListener("click", () => {
                this.navigateTo("track");
                if (this.currentApplicationId) {
                    setTimeout(() => {
                        document.getElementById("trackAppId").value = this.currentApplicationId;
                        this.trackApplication();
                    }, 100);
                }
            });
        }

        const newApplicationBtn = document.getElementById("newApplicationBtn");
        if (newApplicationBtn) {
            newApplicationBtn.addEventListener("click", () => {
                this.resetApplicationForm();
            });
        }
    },

    setupApplicationForm: function() {
        document.querySelectorAll(".form-step").forEach(step => step.classList.remove("active"));
        document.querySelector(".form-step[data-step='1']")?.classList.add("active");
       
        document.querySelectorAll(".progress-step").forEach(step => step.classList.remove("active"));
        document.querySelector(".progress-step[data-step='1']")?.classList.add("active");
       
        this.calculateFare();
    },

    showStep: function(step) {
        document.querySelectorAll(".form-step").forEach(s => s.classList.remove("active"));
        document.querySelectorAll(".progress-step").forEach(s => s.classList.remove("active"));
       
        document.querySelector(`.form-step[data-step="${step}"]`)?.classList.add("active");
        document.querySelector(`.progress-step[data-step="${step}"]`)?.classList.add("active");
       
        if (step === "3") {
            this.updateReviewSection();
            this.updatePaymentAmount();
        }
        if (step === "4") this.updateApplicationDetails();
    },

    nextStep: function(step) {
        const currentStep = document.querySelector(".form-step.active")?.dataset.step || "1";
        if (this.validateStep(currentStep)) this.showStep(step);
    },

    prevStep: function(step) {
        this.showStep(step);
    },

    validateStep: function(step) {
        let isValid = true;
       
        if (step === "1") {
            const requiredFields = ["appName", "appDob", "appGender", "appMobile", "appEmail", "appAddress"];
           
            requiredFields.forEach(fieldId => {
                const field = document.getElementById(fieldId);
                const error = document.getElementById(`${fieldId}Error`);
               
                if (field && error) {
                    if (!field.value.trim()) {
                        error.textContent = "This field is required";
                        error.style.display = "block";
                        field.classList.add("input-error");
                        isValid = false;
                    } else {
                        error.style.display = "none";
                        field.classList.remove("input-error");
                    }
                }
            });
           
            const emailField = document.getElementById("appEmail");
            if (emailField && emailField.value.trim() && !this.validateEmail(emailField.value)) {
                document.getElementById("appEmailError").textContent = "Please enter a valid email address";
                document.getElementById("appEmailError").style.display = "block";
                emailField.classList.add("input-error");
                isValid = false;
            }
           
            const mobileField = document.getElementById("appMobile");
            if (mobileField && mobileField.value.trim() && !this.validateMobile(mobileField.value)) {
                document.getElementById("appMobileError").textContent = "Please enter a valid 10-digit mobile number";
                document.getElementById("appMobileError").style.display = "block";
                mobileField.classList.add("input-error");
                isValid = false;
            }
        }
       
        if (step === "2") {
            const requiredFields = ["appPassType", "appValidity", "appFromRoute", "appToRoute"];
           
            requiredFields.forEach(fieldId => {
                const field = document.getElementById(fieldId);
                const error = document.getElementById(`${fieldId}Error`);
               
                if (field && error) {
                    if (!field.value) {
                        error.textContent = "This field is required";
                        error.style.display = "block";
                        field.classList.add("input-error");
                        isValid = false;
                    } else {
                        error.style.display = "none";
                        field.classList.remove("input-error");
                    }
                }
            });
           
            const fromRoute = document.getElementById("appFromRoute")?.value;
            const toRoute = document.getElementById("appToRoute")?.value;
           
            if (fromRoute && toRoute && fromRoute === toRoute) {
                document.getElementById("appToRouteError").textContent = "Origin and destination cannot be the same";
                document.getElementById("appToRouteError").style.display = "block";
                document.getElementById("appToRoute").classList.add("input-error");
                isValid = false;
            }
        }
       
        if (!isValid) this.showToast("Please fill all required fields correctly", "error");
       
        return isValid;
    },

    calculateFare: function() {
        const passType = document.getElementById("appPassType")?.value;
        const validity = document.getElementById("appValidity")?.value;
       
        if (!passType || !validity) return;
       
        let baseFare = 0, concession = 0;
       
        switch(passType) {
            case "Student": baseFare = 600; concession = 300; break;
            case "Monthly": baseFare = 900; concession = 0; break;
            case "Senior Citizen": baseFare = 600; concession = 240; break;
            case "Quarterly": baseFare = 2500; concession = 0; break;
            case "Annual": baseFare = 9000; concession = 0; break;
            default: baseFare = 0; concession = 0;
        }
       
        const validityDays = parseInt(validity);
        let totalFare = baseFare - concession;
       
        if (validityDays === 90) totalFare = totalFare * 3 * 0.9;
        else if (validityDays === 180) totalFare = totalFare * 6 * 0.85;
        else if (validityDays === 365) totalFare = totalFare * 12 * 0.8;
       
        document.getElementById("baseFare").textContent = `₹${baseFare}`;
        document.getElementById("concessionAmount").textContent = `-₹${concession}`;
        document.getElementById("fareAmount").textContent = `₹${Math.round(totalFare)}`;
        document.getElementById("totalFare").textContent = `₹${Math.round(totalFare)}`;
       
        let validityText = "";
        if (validityDays === 30) validityText = "1 Month";
        else if (validityDays === 90) validityText = "3 Months";
        else if (validityDays === 180) validityText = "6 Months";
        else if (validityDays === 365) validityText = "1 Year";
       
        document.getElementById("validityPeriod").textContent = validityText;
    },

    updateReviewSection: function() {
        const appId = `TNSTC-${Date.now().toString().substring(8)}`;
        document.getElementById("reviewAppId").textContent = appId;
        this.currentApplicationId = appId;
       
        document.getElementById("reviewName").textContent = document.getElementById("appName")?.value || "-";
        document.getElementById("reviewPassType").textContent = document.getElementById("appPassType")?.value || "-";
        document.getElementById("reviewRoute").textContent = `${document.getElementById("appFromRoute")?.value || "-"} to ${document.getElementById("appToRoute")?.value || "-"}`;
        document.getElementById("reviewAmount").textContent = document.getElementById("totalFare")?.textContent || "₹0";
       
        const validity = document.getElementById("appValidity")?.value;
        let validityText = "";
        if (validity === "30") validityText = "1 Month";
        else if (validity === "90") validityText = "3 Months";
        else if (validity === "180") validityText = "6 Months";
        else if (validity === "365") validityText = "1 Year";
       
        document.getElementById("reviewValidity").textContent = validityText;
    },

    updatePaymentAmount: function() {
        const amount = document.getElementById("totalFare")?.textContent || "₹0";
        document.getElementById("paymentAmount").textContent = amount.replace("₹", "");
    },

    selectPaymentMethod: function(method) {
        this.selectedPaymentMethod = method;
        document.querySelectorAll(".payment-method").forEach(el => {
            el.classList.toggle("active", el.dataset.method === method);
        });
    },

    processPayment: async function() {
        const termsCheckbox = document.getElementById("agreeTerms");
        if (!termsCheckbox || !termsCheckbox.checked) {
            this.showToast("Please agree to the terms and conditions", "error");
            return;
        }

        const amount = parseInt((document.getElementById("totalFare")?.textContent || "₹0").replace(/[^\d]/g, ""), 10) || 0;
        if (amount <= 0) {
            this.showToast("Invalid payment amount", "error");
            return;
        }

        try {
            const paymentMeta = await this.openRazorpayCheckout({
                amountInRupees: amount,
                method: this.selectedPaymentMethod,
                description: "New Bus Pass Application Payment",
                prefill: {
                    name: document.getElementById("appName")?.value || this.currentUser?.name || "",
                    email: document.getElementById("appEmail")?.value || this.currentUser?.email || "",
                    contact: document.getElementById("appMobile")?.value || this.currentUser?.mobile || ""
                },
                notes: {
                    flow: "new_application",
                    applicationId: this.currentApplicationId || ""
                }
            });

            await this.completePayment(paymentMeta);
        } catch (error) {
            this.showToast(error.message || "Payment was not completed", "error");
        }
    },

    completePayment: async function(paymentMeta) {
        const application = {
            id: this.currentApplicationId,
            name: document.getElementById("appName")?.value || "User",
            email: document.getElementById("appEmail")?.value || "user@example.com",
            mobile: document.getElementById("appMobile")?.value || "9876543210",
            dob: document.getElementById("appDob")?.value || "1990-01-01",
            gender: document.getElementById("appGender")?.value || "Male",
            address: document.getElementById("appAddress")?.value || "Address",
            passType: document.getElementById("appPassType")?.value || "Monthly",
            fromRoute: document.getElementById("appFromRoute")?.value || "Erode",
            toRoute: document.getElementById("appToRoute")?.value || "Perundurai",
            validity: document.getElementById("appValidity")?.value || "30",
            validityText: document.getElementById("reviewValidity")?.textContent || "1 Month",
            status: "pending",
            appliedDate: new Date().toISOString().split('T')[0],
            updatedDate: new Date().toISOString().split('T')[0],
            amount: parseInt(document.getElementById("totalFare")?.textContent.replace("₹", "") || "900"),
            paymentStatus: "paid",
            paymentMethod: paymentMeta?.method || this.selectedPaymentMethod,
            paymentId: paymentMeta?.paymentId || "",
            paymentOrderId: paymentMeta?.orderId || "",
            documents: this.uploadedDocuments,
            userId: this.currentUser?.email || "guest@example.com"
        };
       
        this.applications.push(application);
        this.saveToStorage();

        if (this.useSupabase) {
            try {
                await this.upsertApplicationToSupabase(application);
            } catch (error) {
                console.error("Failed to sync application:", error);
                this.showToast("Application saved locally, but server sync failed.", "warning");
            }
        }

        this.showStep("4");
        this.updateApplicationDetails();
       
        this.addNotification("success", `Your application ${application.id} has been submitted successfully`);
        this.showToast("✅ Payment successful! Application submitted.", "success");
    },

    updateApplicationDetails: function() {
        const application = this.applications.find(app => app.id === this.currentApplicationId);
       
        if (application) {
            document.getElementById("finalAppId").textContent = application.id;
            document.getElementById("finalName").textContent = application.name;
            document.getElementById("finalPassType").textContent = application.passType;
            document.getElementById("finalRoute").textContent = `${application.fromRoute} to ${application.toRoute}`;
            document.getElementById("finalValidity").textContent = application.validityText;
            document.getElementById("finalAmount").textContent = `₹${application.amount}`;
        }
    },

    createPassForApplication: function(app) {
        const today = new Date();
        const expiry = new Date(today);
        expiry.setDate(today.getDate() + parseInt(app.validity));
       
        const passNumber = `TNSTC-ER-${today.getFullYear()}-${this.passes.length + 1001}`;
       
        const pass = {
            passNumber: passNumber,
            name: app.name,
            passType: app.passType,
            route: `${app.fromRoute} to ${app.toRoute}`,
            issueDate: today.toISOString().split('T')[0],
            expiryDate: expiry.toISOString().split('T')[0],
            status: "active",
            qrCode: `TNSTC-${Date.now().toString().substring(8)}`,
            applicationId: app.id,
            userId: app.userId || this.currentUser?.email
        };
       
        this.passes.push(pass);
        this.saveToStorage();

        if (this.useSupabase) {
            this.upsertPassToSupabase(pass).catch((error) => {
                console.error("Failed to sync pass:", error);
            });
        }

        return pass;
    },

    // ===== MY PASS PAGE =====
    initPassPage: function() {
        console.log("Initializing Pass Page");
       
        const downloadPdfBtn = document.getElementById('downloadPdfBtn');
        if (downloadPdfBtn) {
            downloadPdfBtn.addEventListener('click', () => {
                this.downloadPassPDF();
            });
        }
    },

    loadUserPass: function() {
        console.log("Loading user passes");

        const noPassState = document.getElementById("noPassState");
        const activePassCard = document.getElementById("activePass");
        const passHistoryCard = document.getElementById("passHistory");
       
        const historyTable = document.getElementById("passHistoryTable");
        if (!historyTable) return;
       
        historyTable.innerHTML = "";
       
        const userEmail = this.currentUser?.email;
        const userPasses = userEmail ? this.passes.filter(p => p.userId === userEmail) : [];
       
        if (userPasses.length === 0) {
            historyTable.innerHTML = '<tr><td colspan="5" class="text-center text-muted">No passes found</td></tr>';
            if (noPassState) noPassState.classList.remove("hidden");
            if (activePassCard) activePassCard.classList.add("hidden");
            if (passHistoryCard) passHistoryCard.classList.add("hidden");
            return;
        }

        if (noPassState) noPassState.classList.add("hidden");
        if (activePassCard) activePassCard.classList.remove("hidden");
        if (passHistoryCard) passHistoryCard.classList.remove("hidden");
       
        const activePass = userPasses.find(p => p.status === "active") || userPasses[0];
       
        if (activePass) {
            document.getElementById("passNumber").textContent = activePass.passNumber;
            document.getElementById("passUserName").textContent = activePass.name;
            document.getElementById("passType").textContent = activePass.passType;
            document.getElementById("passRoute").textContent = activePass.route;
            document.getElementById("passValidity").textContent = `${this.formatDate(activePass.issueDate)} - ${this.formatDate(activePass.expiryDate)}`;
            document.getElementById("passIssued").textContent = this.formatDate(activePass.issueDate);
            const status = activePass.status || "active";
            document.getElementById("passStatusBadge").textContent = status.charAt(0).toUpperCase() + status.slice(1);
            document.getElementById("passStatusBadge").className = `status-badge ${status}`;
           
            const qrContainer = document.getElementById("passQRCode");
            if (qrContainer) {
                qrContainer.innerHTML = `<div style="font-size: 10px; text-align: center;">${activePass.passNumber}</div><i class="fas fa-qrcode fa-3x"></i>`;
            }
        }
       
        userPasses.forEach(pass => {
            const row = document.createElement("tr");
            row.innerHTML = `
                <td>${pass.passNumber}</td>
                <td>${pass.passType}</td>
                <td>${this.formatDate(pass.issueDate)}</td>
                <td>${this.formatDate(pass.expiryDate)}</td>
                <td><span class="status-badge ${pass.status}">${pass.status}</span></td>
            `;
            historyTable.appendChild(row);
        });
    },

    downloadPassPDF: function() {
        this.showToast("📥 Downloading pass as PDF...", "info");
        setTimeout(() => this.showToast("✅ Pass downloaded successfully!", "success"), 1500);
    },

    // ===== FILE UPLOAD FUNCTIONS =====
    initFileUploads: function() {
        const photoUpload = document.getElementById("photoUpload");
        const idUpload = document.getElementById("idUpload");
       
        if (photoUpload) {
            photoUpload.addEventListener("click", () => {
                document.getElementById("photoFile").click();
            });
        }
       
        if (idUpload) {
            idUpload.addEventListener("click", () => {
                document.getElementById("idFile").click();
            });
        }
    },

    handleFileUpload: async function(event, type) {
        const file = event.target.files[0];
        if (!file) return;
       
        if (file.size > 2 * 1024 * 1024) {
            this.showToast("File size should be less than 2MB", "error");
            return;
        }
       
        const validImageTypes = ['image/jpeg', 'image/jpg', 'image/png'];
        const validDocTypes = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];
       
        if (type === "photo" && !validImageTypes.includes(file.type)) {
            this.showToast("Please upload JPG or PNG image only", "error");
            return;
        }
       
        if (type === "idProof" && !validDocTypes.includes(file.type)) {
            this.showToast("Please upload PDF, JPG or PNG files only", "error");
            return;
        }
       
        let remoteUpload = null;
        if (this.useSupabase) {
            try {
                remoteUpload = await this.uploadFileToSupabase(file, type);
            } catch (error) {
                console.error("File upload failed:", error);
                this.showToast("File upload to server failed", "error");
                return;
            }
        }

        this.uploadedDocuments[type] = {
            name: file.name,
            size: file.size,
            type: file.type,
            path: remoteUpload?.filePath || null,
            url: remoteUpload?.publicUrl || null
        };
        this.updateUploadedFileUI(type);
        this.showToast(`${type === "photo" ? "Photo" : "ID Proof"} uploaded successfully`, "success");
    },

    updateUploadedFileUI: function(type) {
        const containerId = type === "photo" ? "uploadedPhoto" : "uploadedId";
        const container = document.getElementById(containerId);
       
        if (!container) return;
       
        const file = this.uploadedDocuments[type];
        if (!file) {
            container.innerHTML = "";
            return;
        }
       
        const fileSize = (file.size / 1024).toFixed(2);
        container.innerHTML = `
            <div class="uploaded-file">
                <div>
                    <i class="fas fa-file"></i>
                    <span>${file.name} (${fileSize} KB)</span>
                </div>
                <button type="button" class="btn btn-sm btn-danger" onclick="AppState.removeUploadedFile('${type}')">
                    <i class="fas fa-times"></i>
                </button>
            </div>
        `;
    },

    removeUploadedFile: function(type) {
        this.uploadedDocuments[type] = null;
        this.updateUploadedFileUI(type);
        this.showToast("File removed", "info");
    },

    // ===== CAPTCHA FUNCTIONS =====
    generateCaptchas: function() {
        this.generateCaptcha("login");
        this.generateCaptcha("register");
        this.generateCaptcha("staff");
        this.generateCaptcha("apply");
        this.generateCaptcha("reset");
    },

    generateCaptcha: function(type) {
        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        let captcha = "";
        for (let i = 0; i < 6; i++) {
            captcha += chars.charAt(Math.floor(Math.random() * chars.length));
        }
       
        this.captchaCodes[type] = captcha;
       
        const displayElement = document.getElementById(`${type}Captcha`);
        if (displayElement) displayElement.textContent = captcha;
    },

    // ===== NAVIGATION =====
    navigateTo: function(page) {
        console.log("Navigating to:", page);
       
        if (page === "logout") {
            if (this.useSupabase) {
                this.supabase.auth.signOut().catch((error) => {
                    console.error("Supabase sign-out failed:", error);
                });
            }
            this.currentUser = null;
            this.saveToStorage();
            this.showToast("Logged out successfully", "success");
            this.updateUI();
            page = "home";
        }

        document.querySelectorAll(".page").forEach(p => p.classList.remove("active"));
        document.getElementById(page)?.classList.add("active");

        document.querySelectorAll(".nav-link").forEach(link => link.classList.remove("active"));
        const targetLink = document.querySelector(`.nav-link[data-page="${page}"]`);
        if (targetLink) targetLink.classList.add("active");

        if (page === "apply") this.setupApplicationForm();
        if (page === "pass") this.loadUserPass();
        if (page === "track") this.resetTrackingForm();
        if (page === "renew") this.resetRenewalForm();
        if (page === "login") this.switchForm("login");

        window.scrollTo({ top: 0, behavior: "smooth" });
    },

    resetTrackingForm: function() {
        document.getElementById("trackAppId").value = "";
        document.getElementById("trackMobile").value = "";
        document.getElementById("trackingResult")?.classList.add("hidden");
        document.getElementById("noAppFound")?.classList.add("hidden");
    },

    resetApplicationForm: function() {
        const form = document.getElementById("passApplicationForm");
        if (form) form.reset();
       
        this.uploadedDocuments = { photo: null, idProof: null };
        this.updateUploadedFileUI("photo");
        this.updateUploadedFileUI("idProof");
       
        this.showStep("1");
       
        this.selectedPaymentMethod = "card";
        document.querySelectorAll(".payment-method").forEach(el => {
            el.classList.toggle("active", el.dataset.method === "card");
        });
       
        this.navigateTo("apply");
    },

    // ===== SETUP EVENT LISTENERS =====
    setupEventListeners: function () {
        console.log("Setting up event listeners...");

        // Delegate page navigation so dynamically added buttons also work reliably.
        document.addEventListener("click", (e) => {
            if (!(e.target instanceof Element)) return;

            const staffActionTarget = e.target.closest("[data-staff-action]");
            if (staffActionTarget) {
                try {
                    e.preventDefault();
                    const action = staffActionTarget.getAttribute("data-staff-action");
                    const appId = staffActionTarget.getAttribute("data-app-id") || "";

                    if (action === "view-application") this.viewApplication(appId);
                    if (action === "approve-application") this.approveApplication(appId);
                    if (action === "reject-application") this.rejectApplication(appId);
                } catch (error) {
                    console.error("Staff row action failed", error);
                    this.showToast("Action failed. Please reload and try again.", "error");
                }
                return;
            }

            if (e.target.closest("#reviewApplicationsBtn")) {
                try {
                    e.preventDefault();
                    this.showApplicationsReview();
                } catch (error) {
                    console.error("Review Applications failed", error);
                    this.showToast("Unable to open review. Please reload.", "error");
                }
                return;
            }

            if (e.target.closest("#generatePassesBtn")) {
                try {
                    e.preventDefault();
                    this.showPassGeneration();
                } catch (error) {
                    console.error("Generate Passes failed", error);
                    this.showToast("Unable to open pass generation. Please reload.", "error");
                }
                return;
            }

            if (e.target.closest("#staffLogoutBtn")) {
                try {
                    e.preventDefault();
                    this.staffLogout();
                } catch (error) {
                    console.error("Staff logout failed", error);
                }
                return;
            }

            const target = e.target.closest("[data-page]");
            if (!target) return;
            const page = target.dataset.page;
            if (!page) return;
            e.preventDefault();
            this.navigateTo(page);
        });
       
        document.querySelectorAll(".nav-link").forEach((link) => {
            link.addEventListener("click", (e) => {
                e.preventDefault();
                const page = link.dataset.page;
                this.navigateTo(page);
            });
        });

        document.querySelectorAll(".lang-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
                const lang = btn.dataset.lang;
                this.switchLanguage(lang);
            });
        });

        const helpBtn = document.getElementById("helpBtn");
        if (helpBtn) {
            helpBtn.addEventListener("click", () => this.showModal('helpModal'));
        }

        const helpLink = document.getElementById("helpLink");
        if (helpLink) {
            helpLink.addEventListener("click", (e) => {
                e.preventDefault();
                this.showModal('helpModal');
            });
        }

        document.querySelectorAll("#termsLink, #termsLink2, #termsLinkFooter").forEach(link => {
            link.addEventListener("click", (e) => {
                e.preventDefault();
                this.showModal('termsModal');
            });
        });

        const privacyLink = document.getElementById("privacyLink");
        if (privacyLink) {
            privacyLink.addEventListener("click", (e) => {
                e.preventDefault();
                this.showModal('privacyModal');
            });
        }

        const closeButtons = [
            "closeHelpModal", "closeTermsModal", "closePrivacyModal",
            "closeForgotPasswordModal", "closeStaffModal"
        ];
       
        closeButtons.forEach(btnId => {
            const btn = document.getElementById(btnId);
            if (btn) {
                btn.addEventListener("click", () => {
                    const modalId = btnId.replace("close", "").replace("Modal", "Modal");
                    this.hideModal(modalId);
                });
            }
        });

        const notificationBadge = document.getElementById("notificationBadge");
        if (notificationBadge) {
            notificationBadge.addEventListener("click", (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.showNotifications();
            });
        }

        const markAllReadBtn = document.getElementById("markAllRead");
        if (markAllReadBtn) {
            markAllReadBtn.addEventListener("click", () => {
                this.markAllNotificationsRead();
            });
        }
    },

    // ===== MODAL FUNCTIONS =====
    initModalHandlers: function() {
        document.addEventListener("click", (e) => {
            document.querySelectorAll(".modal").forEach((modal) => {
                if (modal.style.display === "flex" && e.target === modal) {
                    modal.style.display = "none";
                }
            });
        });
    },

    showModal: function(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) modal.style.display = "flex";
    },

    hideModal: function(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) modal.style.display = "none";
    },

    // ===== NOTIFICATION FUNCTIONS =====
    addNotification: function(type, message) {
        const notification = {
            id: Date.now(),
            type,
            message,
            timestamp: new Date().toISOString(),
            read: false
        };
       
        this.notifications.unshift(notification);
        this.saveToStorage();
        this.updateNotificationBadge();

        if (this.useSupabase) {
            this.insertNotificationToSupabase(notification).catch((error) => {
                console.error("Failed to sync notification:", error);
            });
        }
    },

    updateNotificationBadge: function() {
        const unreadCount = this.notifications.filter(n => !n.read).length;
        const badge = document.getElementById("notificationBadge");
       
        if (badge) {
            if (unreadCount > 0) {
                badge.textContent = unreadCount > 99 ? "99+" : unreadCount;
                badge.classList.remove("hidden");
            } else {
                badge.classList.add("hidden");
            }
        }
    },

    showNotifications: function() {
        const panel = document.getElementById("notificationsPanel");
        if (panel) {
            panel.classList.toggle("show");
            this.loadNotifications();
        }
    },

    loadNotifications: function() {
        const container = document.getElementById("notificationsList");
        if (!container) return;
       
        container.innerHTML = "";
       
        if (this.notifications.length === 0) {
            container.innerHTML = '<div class="notification-item"><p class="text-muted text-center">No notifications</p></div>';
            return;
        }
       
        this.notifications.forEach(notification => {
            const item = document.createElement("div");
            item.className = `notification-item ${notification.read ? "" : "unread"}`;
            item.innerHTML = `
                <div class="d-flex justify-content-between align-items-center">
                    <strong>${notification.message}</strong>
                    <small class="text-muted">${this.formatTime(notification.timestamp)}</small>
                </div>
            `;
           
            item.addEventListener("click", () => {
                notification.read = true;
                this.saveToStorage();
                this.updateNotificationBadge();
                item.classList.remove("unread");

                if (this.useSupabase && typeof notification.id === "number") {
                    this.markNotificationReadInSupabase(notification.id).catch((error) => {
                        console.error("Failed to mark notification as read:", error);
                    });
                }
            });
           
            container.appendChild(item);
        });
    },

    markAllNotificationsRead: function() {
        this.notifications.forEach(notification => notification.read = true);
        this.saveToStorage();
        this.updateNotificationBadge();
        this.loadNotifications();
        this.showToast("All notifications marked as read", "success");

        if (this.useSupabase) {
            this.markAllNotificationsReadInSupabase().catch((error) => {
                console.error("Failed to mark all notifications as read:", error);
            });
        }
    },

    // ===== UTILITY FUNCTIONS =====
    formatDate: function(dateString) {
        if (!dateString) return "-";
        try {
            const date = new Date(dateString);
            if (isNaN(date.getTime())) return "-";
            return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
        } catch (error) {
            return "-";
        }
    },

    formatTime: function(timestamp) {
        const date = new Date(timestamp);
        const now = new Date();
        const diff = now - date;
       
        if (diff < 60000) return "Just now";
        if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
        if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
        return date.toLocaleDateString();
    },

    validateEmail: function(email) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    },

    validateMobile: function(mobile) {
        return /^[6-9]\d{9}$/.test(mobile);
    },

    validatePassword: function(password) {
        return password.length >= 8 && /\d/.test(password) && /[a-zA-Z]/.test(password);
    },

    sanitizeInput: function(input) {
        return input.replace(/[<>]/g, '');
    },

    calculatePasswordStrength: function(password) {
        let strength = 0;
        if (password.length >= 8) strength += 25;
        if (/[a-z]/.test(password)) strength += 25;
        if (/[A-Z]/.test(password)) strength += 25;
        if (/\d/.test(password)) strength += 25;
        return strength;
    },

    showToast: function(message, type = "info", duration = 5000) {
        const toastContainer = document.getElementById("toastContainer");
        if (!toastContainer) return;
       
        const toast = document.createElement("div");
        toast.className = `toast ${type}`;
       
        const icons = { success: "✅", error: "❌", warning: "⚠️", info: "ℹ️" };
       
        toast.innerHTML = `
            <span style="font-size: 1.2rem;">${icons[type] || "ℹ️"}</span>
            <span>${message}</span>
            <button class="toast-close">&times;</button>
        `;
       
        toastContainer.appendChild(toast);
        setTimeout(() => toast.classList.add("show"), 10);
       
        toast.querySelector(".toast-close").addEventListener("click", () => {
            toast.classList.remove("show");
            setTimeout(() => toast.remove(), 300);
        });
       
        setTimeout(() => {
            toast.classList.remove("show");
            setTimeout(() => toast.remove(), 300);
        }, duration);
    },

    initToastSystem: function() {},

    showLoading: function() {
        const overlay = document.getElementById("loadingOverlay");
        if (overlay) overlay.style.display = "flex";
    },

    hideLoading: function() {
        const overlay = document.getElementById("loadingOverlay");
        if (overlay) overlay.style.display = "none";
    },

    updateUI: function() {
        this.updateConnectionStatus();
        const loginBtn = document.querySelector('.nav-link.login-btn');
        if (loginBtn) {
            if (this.currentUser) {
                loginBtn.innerHTML = '<i class="fas fa-sign-out-alt"></i> <span>Logout</span>';
                loginBtn.dataset.page = "logout";
            } else {
                loginBtn.innerHTML = '<i class="fas fa-sign-in-alt"></i> <span>Login</span>';
                loginBtn.dataset.page = "login";
            }
        }
       
        if (this.currentUser) {
            document.querySelectorAll("#passUserName").forEach(el => {
                if (el) el.textContent = this.currentUser.name;
            });
        }
    },

    switchLanguage: function(lang) {
        this.currentLanguage = lang;
        document.querySelectorAll(".lang-btn").forEach(btn => {
            btn.classList.toggle("active", btn.dataset.lang === lang);
        });
        this.showToast(`Language switched to ${lang === "en" ? "English" : "Tamil"}`, "info");
    }
};

// Expose AppState for inline handlers used in generated dashboard/action markup.
window.AppState = AppState;

// Initialize the application
document.addEventListener("DOMContentLoaded", function () {
    console.log("DOM loaded, initializing application...");
    AppState.init().catch((error) => {
        console.error("Initialization failed:", error);
    });
});

// Global utility
window.formatCurrency = function (amount) {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(amount);
};

// Add staff dashboard styles
const style = document.createElement('style');
style.textContent = `
    .staff-dashboard { padding: 20px; }
    .staff-header { text-align: center; margin-bottom: 30px; padding-bottom: 20px; border-bottom: 2px solid var(--border-color); }
    .staff-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px; margin-bottom: 30px; }
    .staff-actions { margin-bottom: 30px; }
    .action-buttons { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px; margin-top: 20px; }
    .recent-applications { margin-top: 30px; }
    .applications-table { width: 100%; border-collapse: collapse; margin-top: 15px; }
    .applications-table th { background: var(--tnstc-blue); color: white; padding: 12px; text-align: left; }
    .applications-table td { padding: 12px; border-bottom: 1px solid var(--border-color); }
    .applications-table tr:hover { background: #f8f9fa; }
    .application-item { background: white; border-radius: 8px; padding: 15px; margin-bottom: 15px; border: 1px solid var(--border-color); display: flex; justify-content: space-between; align-items: center; }
    .app-info { flex: 1; }
    .app-actions { display: flex; gap: 10px; }
    .professional-error { color: var(--danger-color); font-size: 0.875rem; margin-top: 5px; display: none; }
    @media (max-width: 768px) {
        .application-item { flex-direction: column; text-align: center; }
        .app-actions { margin-top: 15px; justify-content: center; }
    }
`;
document.head.appendChild(style);