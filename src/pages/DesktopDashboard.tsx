import { ReactNode, useMemo, useState } from "react";
import { ConfigProvider, Layout, Menu, Tooltip } from "antd";
import type { MenuProps } from "antd";
import { Link, useNavigate } from "react-router-dom";
import { useTabParam } from "../utils/useTabParam";
import {
  IconBolt,
  IconChartBar,
  IconChartLine,
  IconCreditCard,
  IconDeviceMobileBolt,
  IconGauge,
  IconKey,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconLogout,
  IconMessage2,
  IconPlugConnected,
  IconReceipt2,
  IconTags,
  IconTrendingUp,
  IconUserPlus,
  IconUsers,
  IconWorldSearch,
} from "@tabler/icons-react";
import logo from "../assets/logo.png";
import { appSession } from "../utils/appStorage";
import { getAdminTabItems } from "./adminTabItems";
import TokenMeters from "./TokenMeters";

const { Sider, Header, Content } = Layout;

const ICON_PROPS = { size: 18, stroke: 1.7 };

// Sidebar icons and grouping for the admin sections (keys from getAdminTabItems).
const ADMIN_ICONS: Record<string, ReactNode> = {
  "1": <IconUsers {...ICON_PROPS} />,
  "2": <IconGauge {...ICON_PROPS} />,
  "4": <IconPlugConnected {...ICON_PROPS} />,
  "5": <IconCreditCard {...ICON_PROPS} />,
  "6": <IconKey {...ICON_PROPS} />,
  "11": <IconMessage2 {...ICON_PROPS} />,
  "7": <IconChartBar {...ICON_PROPS} />,
  "8": <IconChartLine {...ICON_PROPS} />,
  "9": <IconWorldSearch {...ICON_PROPS} />,
  "10": <IconReceipt2 {...ICON_PROPS} />,
  "12": <IconDeviceMobileBolt {...ICON_PROPS} />,
  "13": <IconTags {...ICON_PROPS} />,
  "14": <IconTrendingUp {...ICON_PROPS} />,
};
const REPORT_KEYS = ["7", "14", "8", "9", "12", "10"];

interface Section {
  key: string;
  label: string;
  icon: ReactNode;
  group: "Operations" | "Reports" | "Account";
  content: ReactNode;
}

const initials = (first?: string, last?: string) =>
  `${(first || "").charAt(0)}${(last || "").charAt(0)}`.toUpperCase() || "U";

const DesktopDashboard = () => {
  const navigate = useNavigate();
  const user = appSession.getUser();
  const [collapsed, setCollapsed] = useState(false);

  const isStaff =
    user?.role === "Super Admin" || user?.role === "System User";
  const isAccountHolder = user?.role === "Tenant" || user?.role === "Landlord";

  const sections: Section[] = useMemo(() => {
    if (!user?.is_verified) return [];
    if (isStaff) {
      return getAdminTabItems(user).map((item) => ({
        key: String(item.key),
        label: String(item.label),
        icon: ADMIN_ICONS[String(item.key)],
        group: REPORT_KEYS.includes(String(item.key)) ? "Reports" : "Operations",
        content: item.children,
      }));
    }
    if (isAccountHolder) {
      return [
        {
          key: "token-meters",
          label: "My Token Meters",
          icon: <IconBolt {...ICON_PROPS} />,
          group: "Account",
          content: <TokenMeters />,
        },
      ];
    }
    return [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.role, user?.is_verified]);

  // The open section lives in the URL (?tab=<key>) so a reload keeps it.
  const [activeKey, setActiveKey] = useTabParam(
    sections.map((s) => s.key),
    sections[0]?.key || ""
  );
  // Keep sections mounted once opened (like the tabs did), so filters and
  // loaded data survive switching between menu items.
  const [visited, setVisited] = useState<string[]>(
    activeKey ? [activeKey] : []
  );

  const open = (key: string) => {
    setActiveKey(key);
    setVisited((prev) => (prev.includes(key) ? prev : [...prev, key]));
  };

  const active = sections.find((s) => s.key === activeKey);

  const groups = ["Operations", "Reports", "Account"] as const;
  const menuItems: MenuProps["items"] = groups
    .map((group) => {
      const children = sections
        .filter((s) => s.group === group)
        .map((s) => ({ key: s.key, icon: s.icon, label: s.label }));
      if (!children.length) return null;
      return collapsed
        ? children
        : [{ type: "group" as const, key: `g-${group}`, label: group, children }];
    })
    .filter(Boolean)
    .flat() as MenuProps["items"];

  const logout = () => {
    sessionStorage.clear();
    navigate("/");
  };

  return (
    <ConfigProvider
      theme={{
        token: { colorPrimary: "#1d6a96", fontFamily: '"Open Sans", sans-serif' },
        components: {
          Menu: {
            darkItemBg: "transparent",
            darkSubMenuItemBg: "transparent",
            darkItemSelectedBg: "rgba(255,255,255,0.14)",
            darkItemSelectedColor: "#ffffff",
            darkItemColor: "rgba(255,255,255,0.72)",
            darkItemHoverColor: "#ffffff",
            darkItemHoverBg: "rgba(255,255,255,0.07)",
            darkGroupTitleColor: "rgba(255,255,255,0.42)",
            itemBorderRadius: 8,
            itemHeight: 42,
            itemMarginInline: 12,
            iconSize: 18,
            collapsedIconSize: 18,
          },
        },
      }}
    >
      <Layout className="dd-layout">
        <Sider
          className="dd-sider"
          width={248}
          collapsedWidth={76}
          collapsed={collapsed}
          breakpoint="lg"
          onBreakpoint={(broken) => setCollapsed(broken)}
          trigger={null}
        >
          <div className="dd-sider-inner">
            <Link to="/" className="dd-brand">
              <img src={logo} alt="Si-Maxis logo" />
              {!collapsed && (
                <div className="dd-brand-text">
                  <span className="dd-brand-name">SI-MAXIS</span>
                  <span className="dd-brand-sub">
                    {isStaff ? "Admin Console" : "Customer Portal"}
                  </span>
                </div>
              )}
            </Link>

            <div className="dd-menu-scroll">
              <Menu
                theme="dark"
                mode="inline"
                selectedKeys={[activeKey]}
                inlineCollapsed={collapsed}
                items={menuItems}
                onClick={({ key }) => open(String(key))}
              />
            </div>

            <div className="dd-sider-footer">
              <Menu
                theme="dark"
                mode="inline"
                selectable={false}
                inlineCollapsed={collapsed}
                items={[
                  {
                    key: "register",
                    icon: <IconUserPlus {...ICON_PROPS} />,
                    label: "Register User",
                  },
                  {
                    key: "logout",
                    icon: <IconLogout {...ICON_PROPS} />,
                    label: "Logout",
                  },
                ]}
                onClick={({ key }) =>
                  key === "register" ? navigate("/register") : logout()
                }
              />
            </div>
          </div>
        </Sider>

        <Layout className="dd-main">
          <Header className="dd-header">
            <div className="d-flex align-items-center gap-3">
              <Tooltip title={collapsed ? "Expand menu" : "Collapse menu"}>
                <button
                  type="button"
                  className="dd-icon-btn"
                  aria-label={collapsed ? "Expand menu" : "Collapse menu"}
                  onClick={() => setCollapsed((c) => !c)}
                >
                  {collapsed ? (
                    <IconLayoutSidebarLeftExpand size={20} stroke={1.7} />
                  ) : (
                    <IconLayoutSidebarLeftCollapse size={20} stroke={1.7} />
                  )}
                </button>
              </Tooltip>
              <div>
                <div className="dd-page-title">
                  {active?.label || "Dashboard"}
                </div>
                <div className="dd-page-sub">
                  {active?.group === "Reports"
                    ? "Reports"
                    : isStaff
                    ? "Operations"
                    : "My account"}
                </div>
              </div>
            </div>

            <div className="dd-user">
              <div className="dd-avatar">
                {initials(user?.first_name, user?.last_name)}
              </div>
              <div className="dd-user-text">
                <span className="dd-user-name">
                  {user?.first_name} {user?.last_name}
                </span>
                <span className="dd-user-role">{user?.role}</span>
              </div>
            </div>
          </Header>

          <Content className="dd-content">
            {!user?.is_verified ? (
              <div className="dd-card dd-card-narrow">
                <div className="awaiting-card">Account awaiting approval</div>
              </div>
            ) : (
              sections
                .filter((s) => visited.includes(s.key) || s.key === activeKey)
                .map((s) => (
                  <div
                    key={s.key}
                    className={`dd-card ${isAccountHolder ? "dd-card-narrow" : ""}`}
                    style={{ display: s.key === activeKey ? undefined : "none" }}
                  >
                    {s.content}
                  </div>
                ))
            )}
          </Content>
        </Layout>
      </Layout>
    </ConfigProvider>
  );
};

export default DesktopDashboard;
