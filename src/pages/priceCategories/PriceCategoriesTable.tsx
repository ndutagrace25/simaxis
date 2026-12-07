/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import moment from "moment";
import {
  Alert,
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Space,
  Table,
  Tag,
  Tooltip,
} from "antd";
import { IconPlus, IconRefresh } from "@tabler/icons-react";
import Swal from "sweetalert2";
import { isMobile } from "react-device-detect";
import axiosInstance from "../../utils/axios";
import usePriceCategories, {
  PriceCategory,
} from "../../features/priceCategories/usePriceCategories";

// Price categories are kept in sync with Stron: adding, editing or deleting
// here does the same on Stron first, and only saves if Stron accepts it.

type EditorState =
  | { mode: "create" }
  | { mode: "edit"; category: PriceCategory }
  | { mode: "link"; category: PriceCategory }
  | null;

const errorMessage = (error: any) =>
  error?.response?.data?.message || error?.message || "Something went wrong";

const PriceCategoriesTable = () => {
  const { categories, loading, error, reload } = usePriceCategories();
  const [editor, setEditor] = useState<EditorState>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [form] = Form.useForm();

  const unlinked = categories.filter((c) => !c.price_id).length;

  const openEditor = (state: EditorState) => {
    form.resetFields();
    if (state?.mode === "edit") {
      form.setFieldsValue({
        name: state.category.name,
        price: state.category.price,
        remark: state.category.remark,
      });
    }
    setEditor(state);
  };

  const save = async () => {
    if (!editor) return;
    const values = await form.validateFields();
    setSaving(true);
    try {
      let response;
      if (editor.mode === "create") {
        response = await axiosInstance.post("/price-categories", values);
      } else if (editor.mode === "edit") {
        response = await axiosInstance.put(
          `/price-categories/${editor.category.id}`,
          values
        );
      } else {
        response = await axiosInstance.patch(
          `/price-categories/${editor.category.id}/link`,
          values
        );
      }
      setEditor(null);
      await reload();
      Swal.fire("Saved", response.data.message, "success");
    } catch (err) {
      Swal.fire("Not saved", errorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (category: PriceCategory) => {
    setDeletingId(category.id);
    try {
      const response = await axiosInstance.delete(
        `/price-categories/${category.id}`
      );
      await reload();
      Swal.fire("Deleted", response.data.message, "success");
    } catch (err) {
      Swal.fire("Not deleted", errorMessage(err), "error");
    } finally {
      setDeletingId(null);
    }
  };

  const columns: any[] = [
    { title: "Category", dataIndex: "name", key: "name" },
    {
      title: "Price per unit",
      dataIndex: "price",
      key: "price",
      render: (value: number, row: PriceCategory) =>
        `${row.price_unit} ${Number(value).toFixed(2)}`,
    },
    {
      title: "VAT",
      dataIndex: "vat_rate",
      key: "vat_rate",
      render: (value: number) => `${value}%`,
    },
    {
      title: "Stron price ID",
      dataIndex: "price_id",
      key: "price_id",
      render: (value: string | null) =>
        value ? (
          <Tag color="green">{value}</Tag>
        ) : (
          <Tooltip title="Existed on Stron before. Link its Stron price ID to edit or delete it.">
            <Tag color="orange">Not linked</Tag>
          </Tooltip>
        ),
    },
    {
      title: "Updated",
      dataIndex: "updated_at",
      key: "updated_at",
      render: (value: string) => moment(value).format("YYYY/MM/D HH:mm"),
    },
    {
      title: "Action",
      key: "action",
      render: (_: unknown, row: PriceCategory) =>
        row.price_id ? (
          <Space>
            <Button size="small" onClick={() => openEditor({ mode: "edit", category: row })}>
              Edit
            </Button>
            <Popconfirm
              title={`Delete "${row.name}"?`}
              description="It will also be deleted on Stron."
              okText="Delete"
              okButtonProps={{ danger: true }}
              onConfirm={() => remove(row)}
            >
              <Button size="small" danger loading={deletingId === row.id}>
                Delete
              </Button>
            </Popconfirm>
          </Space>
        ) : (
          <Button size="small" onClick={() => openEditor({ mode: "link", category: row })}>
            Link Stron ID
          </Button>
        ),
    },
  ];

  const title =
    editor?.mode === "create"
      ? "Add price category"
      : editor?.mode === "edit"
      ? `Edit ${editor.category.name}`
      : editor?.mode === "link"
      ? `Link Stron price ID for ${editor.category.name}`
      : "";

  return (
    <div className="mt-3">
      <div className="d-flex justify-content-between align-items-center gap-2 mb-3">
        <small className="text-muted">
          Changes here are also made on Stron. VAT is 0%; prices are per unit in KES.
        </small>
        <Space>
          <Button onClick={() => reload()}>
            <span className="me-2">Refresh</span>
            <IconRefresh width={16} />
          </Button>
          <Button type="primary" onClick={() => openEditor({ mode: "create" })}>
            <span className="me-2">Add category</span>
            <IconPlus width={16} />
          </Button>
        </Space>
      </div>

      {unlinked > 0 && (
        <Alert
          className="mb-3"
          type="warning"
          showIcon
          message={`${unlinked} categor${unlinked === 1 ? "y was" : "ies were"} created on Stron before this page existed.`}
          description="Stron doesn't let us look up their price IDs. Find each one's ID on the Stron portal's price page and use “Link Stron ID” to enable editing and deleting."
        />
      )}
      {error && <Alert className="mb-3" type="error" showIcon message={error} />}

      <Table
        rowKey="id"
        dataSource={categories}
        columns={columns}
        loading={loading}
        pagination={false}
        scroll={isMobile ? { x: true } : undefined}
      />

      <Modal
        open={!!editor}
        title={title}
        okText={editor?.mode === "link" ? "Link" : "Save to Stron"}
        onOk={save}
        confirmLoading={saving}
        onCancel={() => !saving && setEditor(null)}
        destroyOnClose
      >
        <Form form={form} layout="vertical" preserve={false}>
          {editor?.mode === "link" ? (
            <Form.Item
              name="price_id"
              label="Stron price ID"
              extra="Exactly as shown on the Stron portal. This doesn't change anything on Stron."
              rules={[{ required: true, message: "Enter the Stron price ID" }]}
            >
              <Input maxLength={50} placeholder="e.g. Pr0003" />
            </Form.Item>
          ) : (
            <>
              <Form.Item
                name="name"
                label="Category name"
                extra={
                  editor?.mode === "edit"
                    ? "Can only be renamed while no meters use it."
                    : "A Stron price ID (PC-0001, PC-0002, …) is assigned automatically."
                }
                rules={[{ required: true, message: "Enter a category name" }]}
              >
                <Input maxLength={50} placeholder="e.g. TIER NINE" />
              </Form.Item>
              <Form.Item
                name="price"
                label="Price per unit (KES)"
                rules={[{ required: true, message: "Enter the price" }]}
              >
                <InputNumber min={0.01} max={10000} step={0.01} precision={2} className="w-100" />
              </Form.Item>
              <Form.Item name="remark" label="Remark (optional)">
                <Input maxLength={255} />
              </Form.Item>
            </>
          )}
        </Form>
      </Modal>
    </div>
  );
};

export default PriceCategoriesTable;
