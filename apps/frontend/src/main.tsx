import { render } from "preact"
import "./app.css"
import { createBaseHistory, installApiBasePrefix } from "@shopg41/ui"
import { installDemoFetch } from "./lib/demo"
import Router, { Route } from "preact-router"
import LoginPage from "./pages/LoginPage"
import RegisterPage from "./pages/RegisterPage"
import HomePage from "./pages/HomePage"
import InboxPage from "./pages/InboxPage"
import EmailPage from "./pages/EmailPage"
import ComposePage from "./pages/ComposePage"
import SettingsPage from "./pages/SettingsPage"
import ChatPage from "./pages/ChatPage"
import FolderPage from "./pages/FolderPage"
import NotesPage from "./pages/NotesPage"
import ContactsPage from "./pages/ContactsPage"
import LeadsPage from "./pages/LeadsPage"
import SegmentsPage from "./pages/SegmentsPage"
import CampaignsPage from "./pages/CampaignsPage"
import TodosPage from "./pages/TodosPage"
import SearchPage from "./pages/SearchPage"
import { pluginRoutes } from "./plugins/registry"
import Layout from "./components/Layout"
import { CalendarYearPage, CalendarMonthPage, CalendarDayPage } from "./pages/CalendarPage"
import "./calendar.css"

const baseHistory = createBaseHistory()
installApiBasePrefix()
// Signed-out visitors get a populated demo mailbox (see lib/demo.ts).
installDemoFetch()

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(new URL("sw.js", document.baseURI)).catch(() => {})
  })
}

render(
  <Router history={baseHistory}>
    <Route path="/login" component={LoginPage} />
    <Route path="/register" component={RegisterPage} />
    <Route path="/" component={Layout} default>
      <Route path="/" component={HomePage} />
      <Route path="/inbox" component={InboxPage} />
      <Route path="/sent" component={FolderPage} />
      <Route path="/drafts" component={FolderPage} />
      <Route path="/trash" component={FolderPage} />
      <Route path="/junk" component={FolderPage} />
      <Route path="/email/:id" component={EmailPage} />
      <Route path="/compose" component={ComposePage} />
      <Route path="/compose/:replyTo" component={ComposePage} />
      <Route path="/chat" component={ChatPage} />
      <Route path="/notes" component={NotesPage} />
      <Route path="/contacts" component={ContactsPage} />
      <Route path="/leads" component={LeadsPage} />
      <Route path="/segments" component={SegmentsPage} />
      <Route path="/campaigns" component={CampaignsPage} />
      <Route path="/todos" component={TodosPage} />
      <Route path="/search" component={SearchPage} />
      <Route path="/calendar" component={CalendarYearPage} />
      <Route path="/calendar/:year" component={CalendarYearPage} />
      <Route path="/calendar/:year/:month" component={CalendarMonthPage} />
      <Route path="/calendar/:year/:month/:day" component={CalendarDayPage} />
      <Route path="/settings" component={SettingsPage} />
      {pluginRoutes.map((r) => (
        <Route key={r.path} path={r.path} component={r.component} />
      ))}
    </Route>
  </Router>,
  document.getElementById("root")!,
)
