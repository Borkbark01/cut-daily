const nutrients = { calories: 1008, protein: 1003, carbs: 1005, fat: 1004 };
export function mapUsdaFood(food) {
  const rows = food.foodNutrients ?? [];
  const values = Object.fromEntries(Object.entries(nutrients).map(([key, id]) => {
    const row = rows.find(row => row.nutrientId === id);
    const value = row?.unitName?.toUpperCase() === (key === 'calories' ? 'KCAL' : 'G') ? row.value : null;
    return [key, value];
  }));
  if (!food.description || !Object.values(values).every(value => Number.isFinite(value) && value >= 0)) return null;
  return { name: food.description.slice(0, 100), id: food.fdcId, ...values };
}
export async function searchUsda(query, key) {
  const params = new URLSearchParams({ api_key: key, query, pageSize: '15' });
  const isBarcode = /^\d{8,14}$/.test(query);
  for (const type of isBarcode ? ['Branded'] : ['Branded', 'SR Legacy']) params.append('dataType', type);
  const response = await fetch('https://api.nal.usda.gov/fdc/v1/foods/search?' + params,
    { signal: AbortSignal.timeout(15000), referrerPolicy: 'no-referrer' });
  if (response.status === 429) throw Error('The USDA search limit was reached. Try again later.');
  if (!response.ok) throw Error('USDA search failed. Check the API key and your connection.');
  const payload = await response.json();
  const exact = product => String(product.gtinUpc ?? '').padStart(14, '0') === query.padStart(14, '0');
  return (payload.foods ?? []).filter(food => !isBarcode || exact(food)).map(mapUsdaFood).filter(Boolean);
}
