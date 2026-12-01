import { Tabs } from "antd";
import { appSession } from "../utils/appStorage";
import { getAdminTabItems } from "./adminTabItems";
import { useTabParam } from "../utils/useTabParam";

const AdminTabs = () => {
  const user = appSession.getUser();
  const items = getAdminTabItems(user);
  const [activeKey, setActiveKey] = useTabParam(
    items.map((item) => String(item.key)),
    String(items[0]?.key ?? "1")
  );

  return (
    <Tabs activeKey={activeKey} items={items} onChange={setActiveKey} />
  );
};

export default AdminTabs;
