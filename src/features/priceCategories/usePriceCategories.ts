/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import axiosInstance from "../../utils/axios";

export interface PriceCategory {
  id: string;
  price_id: string | null; // Stron PRICE_ID; null for categories not yet linked
  name: string;
  price: number;
  vat_rate: number;
  price_unit: string;
  remark: string | null;
  is_synced_to_stron: boolean;
  created_at: string;
  updated_at: string;
}

const formatPrice = (price: number) => Number(price).toFixed(2);

// Price categories from the backend (the same list Stron has). Replaces the
// hardcoded category lists in the customer meter screens.
const usePriceCategories = () => {
  const [categories, setCategories] = useState<PriceCategory[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const response = await axiosInstance.get("/price-categories");
      setCategories(response.data.categories || []);
      setError(null);
    } catch (err: any) {
      if (err?.response?.status === 401) {
        window.location.href = "/";
        return;
      }
      setError(err?.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  // "TIER ONE (68.50)"; falls back to the bare name until the list loads.
  const labelFor = (name?: string | null) => {
    const value = name || "Domestic";
    const match = categories.find((c) => c.name === value);
    return match ? `${match.name} (${formatPrice(match.price)})` : value;
  };

  const options = categories.map((c) => ({
    value: c.name,
    label: `${c.name} (${formatPrice(c.price)})`,
  }));

  return { categories, loading, error, reload, labelFor, options };
};

export default usePriceCategories;
