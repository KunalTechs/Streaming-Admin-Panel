import { apiClient } from './api.client';
import { Category, CategoryResponse } from '../types/category.types';

export const categoryService = {
  getCategories: async (): Promise<CategoryResponse> => {
    const response = await apiClient.get<CategoryResponse>('/categories');
    return response.data;
  },

  createCategory: async (name: string, description?: string): Promise<{ success: boolean; category: Category }> => {
    const response = await apiClient.post('/categories/create', { name, description });
    return response.data;
  },

  updateCategory: async (id: string, name: string, description?: string): Promise<{ success: boolean; category: Category }> => {
    const response = await apiClient.put(`/categories/update/${id}`, { name, description });
    return response.data;
  },

  deleteCategory: async (id: string): Promise<{ success: boolean; message: string }> => {
    const response = await apiClient.delete(`/categories/delete/${id}`);
    return response.data;
  }
};
