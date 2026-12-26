import type { ValidationError } from "class-validator";

import { createValidationException, withOwnMessage } from "./validation-errors";

describe("createValidationException", () => {
  it("creates VALIDATION_FAILED with nested field paths and constraint IDs", () => {
    const errors: ValidationError[] = [
      {
        property: "title",
        constraints: { isString: "title must be a string" },
      },
      {
        property: "sections",
        children: [
          {
            property: "0",
            children: [
              {
                property: "title",
                constraints: { minLength: "too short", isNotEmpty: "empty" },
              },
            ],
          },
        ],
      },
    ];

    const response = createValidationException(errors).getResponse();

    expect(response).toEqual({
      message: "VALIDATION_FAILED",
      fields: [
        { field: "title", message: "IS_STRING" },
        { field: "sections.0.title", message: "MIN_LENGTH" },
        { field: "sections.0.title", message: "IS_NOT_EMPTY" },
      ],
    });
  });

  it("maps unknown constraints to INVALID_VALUE", () => {
    const errors: ValidationError[] = [{ property: "email", constraints: { isEmail: "invalid" } }];

    const response = createValidationException(errors).getResponse();

    expect(response).toMatchObject({
      fields: [{ field: "email", message: "INVALID_VALUE" }],
    });
  });

  it("gives the error a failed constraint's own message, also from a nested field", () => {
    const own: unknown = withOwnMessage({
      message: "TOO_MANY_LABELS",
      params: { max: 50 },
    }).context;
    const errors: ValidationError[] = [
      { property: "name", constraints: { isString: "x" } },
      {
        property: "changes",
        children: [
          {
            property: "addLabelIds",
            constraints: { arrayMaxSize: "x" },
            contexts: { arrayMaxSize: own },
          },
        ],
      },
    ];

    expect(createValidationException(errors).getResponse()).toEqual({
      message: "TOO_MANY_LABELS",
      params: { max: 50 },
      fields: [
        { field: "name", message: "IS_STRING" },
        { field: "changes.addLabelIds", message: "INVALID_VALUE" },
      ],
    });
  });

  it("keeps the general message when the own one is no known message ID", () => {
    const errors: ValidationError[] = [
      {
        property: "labelIds",
        constraints: { arrayMaxSize: "x" },
        contexts: { arrayMaxSize: { ownMessage: { message: "NOT_A_MESSAGE" } } },
      },
    ];

    expect(createValidationException(errors).getResponse()).toMatchObject({
      message: "VALIDATION_FAILED",
    });
  });
});
