import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { VerdictBadge } from '@/src/components/VerdictBadge';
import { useAppTheme } from '@/src/theme/colors';
import { SavedFood } from '@/src/types/models';

interface SavedProductsPanelProps {
  products: SavedFood[];
  onUseProduct: (product: SavedFood) => void;
  onEditProduct: (
    id: number,
    patch: Pick<
      SavedFood,
      'name' | 'brand' | 'servingDescription' | 'servingGrams' | 'nutrientsPerServing' | 'nutrientsPer100g'
    >
  ) => Promise<void>;
  onDeleteProduct: (id: number) => Promise<void>;
}

function parseNum(raw: string, fallback: number): number {
  const n = Number(raw.trim().replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : fallback;
}

export function SavedProductsPanel({
  products,
  onUseProduct,
  onEditProduct,
  onDeleteProduct,
}: SavedProductsPanelProps) {
  const { palette } = useAppTheme();
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);

  const [eName, setEName] = useState('');
  const [eBrand, setEBrand] = useState('');
  const [eServing, setEServing] = useState('');
  const [eGrams, setEGrams] = useState('');
  const [eSat, setESat] = useState('');
  const [eAddedSugar, setEAddedSugar] = useState('');
  const [eNatSugar, setENatSugar] = useState('');
  const [eFiber, setEFiber] = useState('');
  const [eVitD, setEVitD] = useState('');
  const [eCals, setECals] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.brand && p.brand.toLowerCase().includes(q))
    );
  }, [products, search]);

  const startEditing = (product: SavedFood) => {
    setEditingId(product.id);
    setEName(product.name);
    setEBrand(product.brand ?? '');
    setEServing(product.servingDescription);
    setEGrams(product.servingGrams !== null ? String(product.servingGrams) : '');
    setESat(String(product.nutrientsPerServing.saturatedFatG));
    setEAddedSugar(String(product.nutrientsPerServing.addedSugarG ?? 0));
    setENatSugar(String(product.nutrientsPerServing.naturalSugarG ?? 0));
    setEFiber(String(product.nutrientsPerServing.fiberG));
    setEVitD(String(product.nutrientsPerServing.vitaminDMcg ?? 0));
    setECals(String(product.nutrientsPerServing.calories));
  };

  const handleSaveEdit = async (product: SavedFood) => {
    if (!eName.trim()) {
      Alert.alert('Nombre requerido', 'Escribe un nombre para el producto.');
      return;
    }
    const addedSugarG = parseNum(eAddedSugar, product.nutrientsPerServing.addedSugarG ?? 0);
    const naturalSugarG = parseNum(eNatSugar, product.nutrientsPerServing.naturalSugarG ?? 0);
    const nextServing = {
      ...product.nutrientsPerServing,
      saturatedFatG: parseNum(eSat, product.nutrientsPerServing.saturatedFatG),
      addedSugarG,
      naturalSugarG,
      sugarG: Math.round((addedSugarG + naturalSugarG) * 10) / 10,
      fiberG: parseNum(eFiber, product.nutrientsPerServing.fiberG),
      vitaminDMcg: parseNum(eVitD, product.nutrientsPerServing.vitaminDMcg ?? 0),
      calories: Math.round(parseNum(eCals, product.nutrientsPerServing.calories)),
    };
    const gramsNum = eGrams.trim() ? parseNum(eGrams, 0) : null;

    await onEditProduct(product.id, {
      name: eName.trim(),
      brand: eBrand.trim() || null,
      servingDescription: eServing.trim() || '1 ración',
      servingGrams: gramsNum && gramsNum > 0 ? gramsNum : null,
      nutrientsPerServing: nextServing,
      nutrientsPer100g: product.nutrientsPer100g,
    });
    setEditingId(null);
  };

  const confirmDelete = (product: SavedFood) => {
    Alert.alert(
      'Eliminar producto',
      `¿Eliminar "${product.name}" de Mis productos?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: () => onDeleteProduct(product.id),
        },
      ]
    );
  };

  if (products.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Ionicons name="bookmark-outline" size={30} color={palette.textMuted} />
        <Text style={[styles.emptyTitle, { color: palette.text }]}>
          Aún no tienes productos guardados
        </Text>
        <Text style={[styles.emptySub, { color: palette.textSecondary }]}>
          Escanea una etiqueta o plato habitual y pulsa «Guardar en Mis productos». Así podrás
          reutilizarlo sin volver a hacer foto o mencionarlo por nombre al escribir.
        </Text>
      </View>
    );
  }

  return (
    <View>
      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Buscar por nombre o marca..."
        placeholderTextColor={palette.textMuted}
        style={[
          styles.searchInput,
          {
            color: palette.text,
            borderColor: palette.border,
            backgroundColor: palette.surfaceElevated,
          },
        ]}
      />

      {filtered.length === 0 ? (
        <Text style={[styles.noMatch, { color: palette.textMuted }]}>
          Ningún producto coincide con «{search}».
        </Text>
      ) : (
        filtered.map((product) => {
          const isEditing = editingId === product.id;
          return (
            <View
              key={product.id}
              style={[
                styles.itemCard,
                { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
              ]}>
              {!isEditing ? (
                <>
                  <View style={styles.itemHeader}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.itemName, { color: palette.text }]}>
                        {product.name}
                      </Text>
                      <Text style={[styles.itemMeta, { color: palette.textMuted }]}>
                        {[product.brand, product.servingDescription].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <VerdictBadge verdict={product.verdict} compact />
                  </View>

                  <Text style={[styles.itemMacros, { color: palette.textSecondary }]}>
                    Sat {product.nutrientsPerServing.saturatedFatG}g · Azúc. añad.{' '}
                    {product.nutrientsPerServing.addedSugarG ?? 0}g · Fibra{' '}
                    {product.nutrientsPerServing.fiberG}g
                    {(product.nutrientsPerServing.vitaminDMcg ?? 0) > 0
                      ? ` · Vit D ${product.nutrientsPerServing.vitaminDMcg}µg`
                      : ''}{' '}
                    · {product.nutrientsPerServing.calories} kcal
                  </Text>

                  <View style={styles.itemActions}>
                    <Pressable
                      onPress={() => onUseProduct(product)}
                      style={[styles.useBtn, { backgroundColor: palette.primary }]}>
                      <Text style={[styles.useBtnText, { color: palette.primaryText }]}>
                        Usar ahora
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => startEditing(product)}
                      style={[
                        styles.smallBtn,
                        { borderColor: palette.border, backgroundColor: palette.surface },
                      ]}>
                      <Ionicons name="pencil-outline" size={16} color={palette.textSecondary} />
                      <Text style={[styles.smallBtnText, { color: palette.textSecondary }]}>
                        Editar
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => confirmDelete(product)}
                      style={[
                        styles.iconOnlyBtn,
                        { borderColor: palette.border, backgroundColor: palette.surface },
                      ]}>
                      <Ionicons name="trash-outline" size={16} color={palette.red} />
                    </Pressable>
                  </View>
                </>
              ) : (
                <View>
                  <Text style={[styles.editHeading, { color: palette.text }]}>Editar producto</Text>
                  <Text style={[styles.fieldLabel, { color: palette.textSecondary }]}>Nombre</Text>
                  <TextInput
                    value={eName}
                    onChangeText={setEName}
                    style={[
                      styles.editInput,
                      { color: palette.text, borderColor: palette.border, backgroundColor: palette.surface },
                    ]}
                  />
                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.fieldLabel, { color: palette.textSecondary }]}>Marca</Text>
                      <TextInput
                        value={eBrand}
                        onChangeText={setEBrand}
                        placeholder="Opcional"
                        placeholderTextColor={palette.textMuted}
                        style={[
                          styles.editInput,
                          { color: palette.text, borderColor: palette.border, backgroundColor: palette.surface },
                        ]}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.fieldLabel, { color: palette.textSecondary }]}>
                        Ración (g)
                      </Text>
                      <TextInput
                        value={eGrams}
                        onChangeText={setEGrams}
                        keyboardType="decimal-pad"
                        placeholder="Ej. 30"
                        placeholderTextColor={palette.textMuted}
                        style={[
                          styles.editInput,
                          { color: palette.text, borderColor: palette.border, backgroundColor: palette.surface },
                        ]}
                      />
                    </View>
                  </View>

                  <Text style={[styles.fieldLabel, { color: palette.textSecondary }]}>
                    Descripción de ración
                  </Text>
                  <TextInput
                    value={eServing}
                    onChangeText={setEServing}
                    style={[
                      styles.editInput,
                      { color: palette.text, borderColor: palette.border, backgroundColor: palette.surface },
                    ]}
                  />

                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.fieldLabel, { color: palette.textSecondary }]}>
                        Grasas sat. (g)
                      </Text>
                      <TextInput
                        value={eSat}
                        onChangeText={setESat}
                        keyboardType="decimal-pad"
                        style={[
                          styles.editInput,
                          { color: palette.text, borderColor: palette.border, backgroundColor: palette.surface },
                        ]}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.fieldLabel, { color: palette.textSecondary }]}>
                        Azúc. añadidos (g)
                      </Text>
                      <TextInput
                        value={eAddedSugar}
                        onChangeText={setEAddedSugar}
                        keyboardType="decimal-pad"
                        style={[
                          styles.editInput,
                          { color: palette.text, borderColor: palette.border, backgroundColor: palette.surface },
                        ]}
                      />
                    </View>
                  </View>

                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.fieldLabel, { color: palette.textSecondary }]}>
                        Azúc. naturales (g)
                      </Text>
                      <TextInput
                        value={eNatSugar}
                        onChangeText={setENatSugar}
                        keyboardType="decimal-pad"
                        style={[
                          styles.editInput,
                          { color: palette.text, borderColor: palette.border, backgroundColor: palette.surface },
                        ]}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.fieldLabel, { color: palette.textSecondary }]}>
                        Fibra (g)
                      </Text>
                      <TextInput
                        value={eFiber}
                        onChangeText={setEFiber}
                        keyboardType="decimal-pad"
                        style={[
                          styles.editInput,
                          { color: palette.text, borderColor: palette.border, backgroundColor: palette.surface },
                        ]}
                      />
                    </View>
                  </View>

                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.fieldLabel, { color: palette.textSecondary }]}>
                        Vitamina D (µg)
                      </Text>
                      <TextInput
                        value={eVitD}
                        onChangeText={setEVitD}
                        keyboardType="decimal-pad"
                        style={[
                          styles.editInput,
                          { color: palette.text, borderColor: palette.border, backgroundColor: palette.surface },
                        ]}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.fieldLabel, { color: palette.textSecondary }]}>
                        Calorías (kcal)
                      </Text>
                      <TextInput
                        value={eCals}
                        onChangeText={setECals}
                        keyboardType="decimal-pad"
                        style={[
                          styles.editInput,
                          { color: palette.text, borderColor: palette.border, backgroundColor: palette.surface },
                        ]}
                      />
                    </View>
                  </View>

                  <View style={styles.itemActions}>
                    <Pressable
                      onPress={() => setEditingId(null)}
                      style={[
                        styles.smallBtn,
                        { flex: 1, borderColor: palette.border, backgroundColor: palette.surface },
                      ]}>
                      <Text style={[styles.smallBtnText, { color: palette.textSecondary }]}>
                        Cancelar
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => handleSaveEdit(product)}
                      style={[styles.useBtn, { flex: 1.3, backgroundColor: palette.primary }]}>
                      <Text style={[styles.useBtnText, { color: palette.primaryText }]}>
                        Guardar cambios
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  emptyBox: { alignItems: 'center', paddingVertical: 20, gap: 6 },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
  emptySub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  searchInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    marginBottom: 10,
  },
  noMatch: { fontSize: 13, textAlign: 'center', paddingVertical: 12 },
  itemCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  itemName: { fontSize: 15, fontWeight: '700' },
  itemMeta: { fontSize: 12, marginTop: 2 },
  itemMacros: {
    fontSize: 12,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  itemActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    alignItems: 'center',
  },
  useBtn: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  useBtnText: { fontSize: 13, fontWeight: '700' },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  smallBtnText: { fontSize: 13, fontWeight: '600' },
  iconOnlyBtn: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editHeading: { fontSize: 14.5, fontWeight: '700', marginBottom: 8 },
  fieldLabel: { fontSize: 12, fontWeight: '600', marginBottom: 4 },
  editInput: {
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13.5,
    marginBottom: 8,
  },
  twoCol: { flexDirection: 'row', gap: 8 },
});
