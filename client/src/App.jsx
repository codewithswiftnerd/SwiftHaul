import { Routes, Route, Navigate } from 'react-router-dom';
import SiteLayout from './components/SiteLayout.jsx';
import { RequireAuth } from './auth/guards.jsx';
import Home from './pages/public/Home.jsx';
import About from './pages/public/About.jsx';
import Services from './pages/public/Services.jsx';
import Book from './pages/public/Book.jsx';
import Track from './pages/public/Track.jsx';
import Contact from './pages/public/Contact.jsx';
import Faq from './pages/public/Faq.jsx';
import Privacy from './pages/public/Privacy.jsx';
import Terms from './pages/public/Terms.jsx';
import Calculator from './pages/public/Calculator.jsx';
import PaymentCallback from './pages/public/PaymentCallback.jsx';
import Notifications from './pages/admin/Notifications.jsx';
import Deliveries from './pages/rider/Deliveries.jsx';
import DeliveryDetail from './pages/rider/DeliveryDetail.jsx';
import RiderProfile from './pages/rider/Profile.jsx';
import Login from './pages/admin/Login.jsx';
import AdminLayout from './pages/admin/AdminLayout.jsx';
import Dashboard from './pages/admin/Dashboard.jsx';
import Orders from './pages/admin/Orders.jsx';
import OrderDetail from './pages/admin/OrderDetail.jsx';
import Staff from './pages/admin/Staff.jsx';
import Roles from './pages/admin/Roles.jsx';
import Settings from './pages/admin/Settings.jsx';
import Audit from './pages/admin/Audit.jsx';
import Pricing from './pages/admin/Pricing.jsx';
import Dispatch from './pages/admin/Dispatch.jsx';
import Riders from './pages/admin/Riders.jsx';
import RiderDetail from './pages/admin/RiderDetail.jsx';
import Customers from './pages/admin/Customers.jsx';
import Messages from './pages/admin/Messages.jsx';
import CustomerDetail from './pages/admin/CustomerDetail.jsx';
import Payments from './pages/admin/Payments.jsx';
import Account from './pages/Account.jsx';
import RiderLayout from './pages/rider/RiderLayout.jsx';
import { STAFF_PATH } from './staffPath.js';

const guard = (el, any) => <RequireAuth any={any}>{el}</RequireAuth>;

export default function App() {
  return (
    <Routes>
      <Route element={<SiteLayout />}>
        <Route index element={<Home />} /><Route path="about" element={<About />} /><Route path="services" element={<Services />} />
        <Route path="book" element={<Book />} /><Route path="track" element={<Track />} /><Route path="contact" element={<Contact />} />
        <Route path="faq" element={<Faq />} /><Route path="calculator" element={<Calculator />} /><Route path="payment/callback" element={<PaymentCallback />} /><Route path="privacy" element={<Privacy />} /><Route path="terms" element={<Terms />} />
      </Route>
      <Route path={STAFF_PATH.slice(1)} element={<Login />} />
      <Route path="admin" element={<RequireAuth><AdminLayout /></RequireAuth>}>
        <Route index element={<Dashboard />} />
        <Route path="orders" element={guard(<Orders />, ['orders.view', 'orders.view_approved'])} />
        <Route path="orders/:id" element={guard(<OrderDetail />, ['orders.view', 'orders.view_approved'])} />
        <Route path="dispatch" element={guard(<Dispatch />, ['orders.assign'])} />
        <Route path="pricing" element={guard(<Pricing />, ['pricing.view'])} />
        <Route path="riders" element={guard(<Riders />, ['riders.view'])} />
        <Route path="riders/:id" element={guard(<RiderDetail />, ['riders.view'])} />
        <Route path="messages" element={guard(<Messages />, ['enquiries.manage'])} />
        <Route path="customers" element={guard(<Customers />, ['customers.view'])} />
        <Route path="customers/:id" element={guard(<CustomerDetail />, ['customers.view'])} />
        <Route path="payments" element={guard(<Payments />, ['payments.view'])} />
        <Route path="notifications" element={guard(<Notifications />, ['notifications.view'])} />
        <Route path="staff" element={guard(<Staff />, ['users.manage'])} />
        <Route path="roles" element={guard(<Roles />, ['roles.manage'])} />
        <Route path="settings" element={guard(<Settings />, ['settings.manage'])} />
        <Route path="audit" element={guard(<Audit />, ['audit.view'])} />
        <Route path="account" element={<Account />} />
      </Route>
      <Route path="rider" element={<RequireAuth role="rider"><RiderLayout /></RequireAuth>}>
        <Route index element={<Deliveries scope="active" />} />
        <Route path="history" element={<Deliveries key="history" scope="history" />} />
        <Route path="deliveries/:id" element={<DeliveryDetail />} />
        <Route path="profile" element={<RiderProfile />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
