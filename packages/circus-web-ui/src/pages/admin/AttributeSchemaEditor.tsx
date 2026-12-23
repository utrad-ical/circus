import React, { useState } from 'react';
import type {
  AttributeSchema,
  AttributesSchema
} from '@utrad-ical/circus-api-schema';
import { ActionPopover, PopoverPanel } from '#components/ActionPopover.tsx';
import Alert from '#components/Alert.tsx';
import { AddItemButton } from '#components/ArrayEditor.tsx';
import Button from '#components/Button.tsx';
import Input from '#components/Input.tsx';
import NumberInput from '#components/NumberInput.tsx';
import Select from '#components/Select.tsx';
import type { Editor } from '#components/editorTypes.tsx';
import styles from './AttributeSchemaEditor.module.css';

const typeOptions = {
  string: 'Text',
  number: 'Number',
  integer: 'Integer',
  boolean: 'Checkbox',
  select: 'Select'
};

type Entry = {
  key: string;
  schema: AttributeSchema;
  required: boolean;
};

const entriesOf = ({
  properties = {},
  required = []
}: AttributesSchema): Entry[] =>
  Object.entries(properties).map(([key, schema]) => ({
    key,
    schema,
    required: required.includes(key)
  }));

const nextKey = (rows: Entry[]) => {
  const keys = new Set(rows.map(row => row.key));
  if (!keys.has('attribute')) return 'attribute';
  let n = 1;
  while (keys.has('attribute' + n)) n++;
  return 'attribute' + n;
};

const isNumeric = (type: AttributeSchema['type']) =>
  type === 'number' || type === 'integer';

const invalidOptions = ({ type, enum: options }: AttributeSchema) =>
  isNumeric(type) &&
  options?.some(value =>
    type === 'integer' ? !Number.isSafeInteger(value) : !Number.isFinite(value)
  );

const Options = (props: {
  type: AttributeSchema['type'];
  name: string;
  options: (string | number)[];
  onChange: (options: (string | number)[]) => void;
}) => {
  const { name, type, options, onChange } = props;
  const replace = (index: number, value: string | number) =>
    onChange(options.map((option, i) => (i === index ? value : option)));
  const summary = options.join(', ') || 'Add options';
  return (
    <ActionPopover
      className={styles.options}
      title={<span>{summary}</span>}
      buttonTitle={summary}
      popupLabel={`Options for ${name}`}
      noCaret={false}
      align="end"
    >
      <PopoverPanel heading={`Options for ${name}`}>
        <div className={styles.choices}>
          {options.map((option, i) => (
            <div key={i}>
              {isNumeric(type) ? (
                <NumberInput
                  aria-label={`Option ${i + 1}`}
                  step={type === 'integer' ? 1 : 'any'}
                  value={typeof option === 'number' ? option : undefined}
                  onChange={value => replace(i, value ?? '')}
                />
              ) : (
                <Input
                  aria-label={`Option ${i + 1}`}
                  value={option}
                  onChange={ev => replace(i, ev.target.value)}
                />
              )}
              <Button
                icon="material-close"
                variant="link"
                size="xsmall"
                title="Remove option"
                onClick={() => onChange(options.filter((_, j) => j !== i))}
              />
            </div>
          ))}
          <AddItemButton onClick={() => onChange([...options, ''])}>
            Add option
          </AddItemButton>
        </div>
      </PopoverPanel>
    </ActionPopover>
  );
};

const AttributeSchemaEditor: Editor<AttributesSchema> = props => {
  const { value, onChange, onValidate, disabled } = props;
  const [original] = useState(() => entriesOf(value));
  // Keep rows independent while two keys temporarily match during a rename.
  const [{ rows, duplicates }, setDraft] = useState({
    rows: original,
    duplicates: new Set<string>()
  });
  const changed = JSON.stringify(original) !== JSON.stringify(rows);
  const update = (next: Entry[]) => {
    const keys = new Set<string>();
    const repeated = new Set<string>();
    for (const { key } of next) {
      if (keys.has(key)) repeated.add(key);
      keys.add(key);
    }
    setDraft({ rows: next, duplicates: repeated });
    const valid =
      !repeated.size && !next.some(row => invalidOptions(row.schema));
    onValidate?.(valid);
    if (!valid) return;
    onChange({
      type: 'object',
      properties: Object.fromEntries(next.map(row => [row.key, row.schema])),
      required: next.filter(row => row.required).map(row => row.key)
    });
  };

  return (
    <fieldset className={styles.editor} disabled={disabled}>
      {rows.map((row, i) => {
        const { key, required, schema } = row;
        const type = schema.enum ? 'select' : (schema.type ?? 'string');
        const duplicate = duplicates.has(key);
        const edit = (patch: Partial<Entry>) =>
          update(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
        return (
          <div className={styles.row} key={i}>
            <div className={styles.key}>
              <Input
                aria-label="Attribute key"
                placeholder="Attribute key"
                value={key}
                aria-invalid={duplicate}
                onChange={ev => edit({ key: ev.target.value })}
              />
              {duplicate && <small role="alert">Duplicate key</small>}
            </div>
            <Select<keyof typeof typeOptions>
              block
              options={typeOptions}
              value={type}
              onChange={next => {
                if (next !== type)
                  edit({
                    schema:
                      next === 'select'
                        ? { type: 'string', enum: [] }
                        : { type: next }
                  });
              }}
            />
            <label className={styles.required}>
              <input
                type="checkbox"
                checked={required}
                onChange={ev => edit({ required: ev.target.checked })}
              />
              Required
            </label>
            {schema.enum && (
              <div className={styles.optionsField}>
                <Options
                  type={schema.type}
                  name={key}
                  options={schema.enum}
                  onChange={options =>
                    edit({ schema: { ...schema, enum: options } })
                  }
                />
                {invalidOptions(schema) && (
                  <small role="alert">
                    {schema.type === 'integer'
                      ? 'Enter an integer for each option.'
                      : 'Enter a number for each option.'}
                  </small>
                )}
              </div>
            )}
            <Button
              className={styles.remove}
              icon="material-close"
              variant="link"
              size="xsmall"
              title="Remove attribute"
              onClick={() => update(rows.filter((_, j) => j !== i))}
            />
          </div>
        );
      })}
      <AddItemButton
        onClick={() =>
          update([
            ...rows,
            { key: nextKey(rows), schema: { type: 'string' }, required: false }
          ])
        }
      >
        Add attribute
      </AddItemButton>
      {changed && (
        <Alert variant="warning">
          Changing the attributes may make the values of existing cases or
          labels invalid (such cases cannot be saved until they are fixed), or
          hide them (the values of removed or renamed attributes are kept but
          not shown). After saving, run <code>circus db check</code> to check
          the existing values.
        </Alert>
      )}
    </fieldset>
  );
};

export default AttributeSchemaEditor;
