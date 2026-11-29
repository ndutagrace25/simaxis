import { Tabs } from "antd";
import { appSession } from "../utils/appStorage";
import { getAdminTabItems } from "./adminTabItems";

const AdminTabs = () => {
  const user = appSession.getUser();
  const onChange = (key: string) => {
    console.log(key);
  };

  return (
    <Tabs
      defaultActiveKey="1"
      items={getAdminTabItems(user)}
      onChange={onChange}
    />
  );
};

export default AdminTabs;
