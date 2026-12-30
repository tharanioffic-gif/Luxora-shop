import React, { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Outlet, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { motion, MotionConfig } from "framer-motion";
import { AuthProvider } from "./context/AuthContext";
import { CartProvider } from "./context/CartContext";
import { ToastProvider } from "./context/ToastContext";
import { WishlistProvider } from "./context/WishlistContext";
import { ErrorBoundary } from "./components/layout/ErrorBoundary";
import { Footer } from "./components/layout/Footer";
import { MobileBottomNav } from "./components/layout/MobileBottomNav";
import { Navbar } from "./components/layout/Navbar";
import { ProtectedRoute } from "./components/layout/ProtectedRoute";
import { PageLoader } from "./components/ui/Skeleton";
import { HomePage } from "./pages/HomePage";

/** Loads a page's code when it is first visited. */
function page<M extends Record<string, unknown>>(load: () => Promise<M>, name: keyof M) {
  return lazy(async () => ({ default: (await load())[name] as React.ComponentType }));
}

const ShopPage = page(() => import("./pages/ShopPage"), "ShopPage");
const ProductDetailPage = page(() => import("./pages/ProductDetailPage"), "ProductDetailPage");
const DropsPage = page(() => import("./pages/DropsPage"), "DropsPage");
const AIStylistPage = page(() => import("./pages/AIStylistPage"), "AIStylistPage");
const VirtualTryOnPage = page(() => import("./pages/VirtualTryOnPage"), "VirtualTryOnPage");
const OutfitBuilderPage = page(() => import("./pages/OutfitBuilderPage"), "OutfitBuilderPage");
const SharedOutfitPage = page(() => import("./pages/SharedOutfitPage"), "SharedOutfitPage");
const StyleQuizPage = page(() => import("./pages/StyleQuizPage"), "StyleQuizPage");
const CommunityPage = page(() => import("./pages/CommunityPage"), "CommunityPage");
const LoginPage = page(() => import("./pages/AuthPages"), "LoginPage");
const RegisterPage = page(() => import("./pages/AuthPages"), "RegisterPage");
const ForgotPasswordPage = page(() => import("./pages/AuthPages"), "ForgotPasswordPage");
const ResetPasswordPage = page(() => import("./pages/AuthPages"), "ResetPasswordPage");
const VerifyEmailPage = page(() => import("./pages/AuthPages"), "VerifyEmailPage");
const AccountPage = page(() => import("./pages/AccountPage"), "AccountPage");
const WishlistPage = page(() => import("./pages/WishlistPage"), "WishlistPage");
const CartPage = page(() => import("./pages/CartPage"), "CartPage");
const CheckoutPage = page(() => import("./pages/CheckoutPage"), "CheckoutPage");
const PaymentResultPage = page(() => import("./pages/PaymentResultPage"), "PaymentResultPage");
const OrdersPage = page(() => import("./pages/OrdersPage"), "OrdersPage");
const LoyaltyPage = page(() => import("./pages/LoyaltyPage"), "LoyaltyPage");
const AboutPage = page(() => import("./pages/InfoPages"), "AboutPage");
const ContactPage = page(() => import("./pages/InfoPages"), "ContactPage");
const ShippingReturnsPage = page(() => import("./pages/InfoPages"), "ShippingReturnsPage");
const PrivacyPage = page(() => import("./pages/InfoPages"), "PrivacyPage");
const TermsPage = page(() => import("./pages/InfoPages"), "TermsPage");
const GuidelinesPage = page(() => import("./pages/InfoPages"), "GuidelinesPage");
const UnsubscribePage = page(() => import("./pages/InfoPages"), "UnsubscribePage");
const NotFoundPage = page(() => import("./pages/InfoPages"), "NotFoundPage");
const AdminLoginPage = page(() => import("./pages/AdminLoginPage"), "AdminLoginPage");
const AdminApp = page(() => import("./pages/admin/AdminApp"), "AdminApp");

const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation();
  const navigation = useNavigationType();
  useEffect(() => {
    if (navigation !== "POP") window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [pathname, navigation]);
  return null;
};

const StoreLayout: React.FC = () => {
  const { pathname } = useLocation();
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <motion.main id="main" key={pathname} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.45 }} className="flex-1">
        <ErrorBoundary>
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </motion.main>
      <Footer />
      <MobileBottomNav />
    </div>
  );
};

const PrivateArea: React.FC = () => (
  <ProtectedRoute>
    <Outlet />
  </ProtectedRoute>
);

const StaffArea: React.FC = () => (
  <ErrorBoundary>
    <Suspense fallback={<PageLoader />}>
      <Outlet />
    </Suspense>
  </ErrorBoundary>
);

export function App() {
  return (
    <BrowserRouter>
      <MotionConfig reducedMotion="user">
        <ToastProvider>
          <AuthProvider>
            <CartProvider>
              <WishlistProvider>
                <ScrollToTop />
                <Routes>
                  <Route element={<StoreLayout />}>
                    <Route index element={<HomePage />} />
                    <Route path="shop" element={<ShopPage />} />
                    <Route path="product/:slug" element={<ProductDetailPage />} />
                    <Route path="drops" element={<DropsPage />} />
                    <Route path="stylist" element={<AIStylistPage />} />
                    <Route path="outfit-builder" element={<OutfitBuilderPage />} />
                    <Route path="look/:token" element={<SharedOutfitPage />} />
                    <Route path="community" element={<CommunityPage />} />
                    <Route path="cart" element={<CartPage />} />
                    <Route path="login" element={<LoginPage />} />
                    <Route path="register" element={<RegisterPage />} />
                    <Route path="forgot-password" element={<ForgotPasswordPage />} />
                    <Route path="reset-password" element={<ResetPasswordPage />} />
                    <Route path="verify-email" element={<VerifyEmailPage />} />
                    <Route path="about" element={<AboutPage />} />
                    <Route path="contact" element={<ContactPage />} />
                    <Route path="shipping-returns" element={<ShippingReturnsPage />} />
                    <Route path="privacy" element={<PrivacyPage />} />
                    <Route path="terms" element={<TermsPage />} />
                    <Route path="community-guidelines" element={<GuidelinesPage />} />
                    <Route path="unsubscribe" element={<UnsubscribePage />} />
                    <Route element={<PrivateArea />}>
                      <Route path="try-on" element={<VirtualTryOnPage />} />
                      <Route path="quiz" element={<StyleQuizPage />} />
                      <Route path="account" element={<AccountPage />} />
                      <Route path="wishlist" element={<WishlistPage />} />
                      <Route path="checkout" element={<CheckoutPage />} />
                      <Route path="payment-result" element={<PaymentResultPage />} />
                      <Route path="orders" element={<OrdersPage />} />
                      <Route path="loyalty" element={<LoyaltyPage />} />
                    </Route>
                    <Route path="*" element={<NotFoundPage />} />
                  </Route>
                  <Route element={<StaffArea />}>
                    <Route path="admin/login" element={<AdminLoginPage />} />
                    <Route
                      path="admin/*"
                      element={
                        <ProtectedRoute adminOnly>
                          <AdminApp />
                        </ProtectedRoute>
                      }
                    />
                  </Route>
                </Routes>
              </WishlistProvider>
            </CartProvider>
          </AuthProvider>
        </ToastProvider>
      </MotionConfig>
    </BrowserRouter>
  );
}

export default App;
