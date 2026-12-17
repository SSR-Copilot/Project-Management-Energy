/*!
 * Copyright (C) Microsoft Corporation. All rights reserved.
 * This file is auto-generated. Do not modify it manually.
 * Changes to this file may be overwritten.
 */

export const dataSourcesInfo = {
  "aadusers": {
    "tableId": "",
    "version": "",
    "primaryKey": "aaduserid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "assumptionsbanks": {
    "tableId": "[dbo].[AssumptionsBanks]",
    "version": "v2",
    "primaryKey": "",
    "dataSourceType": "Connector",
    "apis": {}
  },
  "assumptionsbopcontracts": {
    "tableId": "[dbo].[AssumptionsBoPContracts]",
    "version": "v2",
    "primaryKey": "",
    "dataSourceType": "Connector",
    "apis": {}
  },
  "assumptionsdebt": {
    "tableId": "[dbo].[AssumptionsDebt]",
    "version": "v2",
    "primaryKey": "",
    "dataSourceType": "Connector",
    "apis": {}
  },
  "assumptionskfwtranche": {
    "tableId": "[dbo].[AssumptionsKfWTranche]",
    "version": "v2",
    "primaryKey": "",
    "dataSourceType": "Connector",
    "apis": {}
  },
  "assumptionsrevenue": {
    "tableId": "[dbo].[AssumptionsRevenue]",
    "version": "v2",
    "primaryKey": "",
    "dataSourceType": "Connector",
    "apis": {}
  },
  "businessunits": {
    "tableId": "",
    "version": "",
    "primaryKey": "businessunitid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "createmultiple": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "CreateMultiple": {
        "path": "/api/data/v9.2/{entitySetName}/Microsoft.Dynamics.CRM.CreateMultiple",
        "method": "POST",
        "parameters": [
          {
            "name": "entitySetName",
            "in": "path",
            "required": true,
            "type": "string",
            "format": "dataverse-entity-set-name"
          },
          {
            "name": "Targets",
            "in": "body",
            "required": true,
            "type": "array"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "environmentvariabledefinitions": {
    "tableId": "",
    "version": "",
    "primaryKey": "environmentvariabledefinitionid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "environmentvariablevalues": {
    "tableId": "",
    "version": "",
    "primaryKey": "environmentvariablevalueid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "getazuremapssastoken": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Connector",
    "apis": {
      "Run": {
        "path": "/{connectionId}/triggers/manual/run",
        "method": "POST",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "input",
            "in": "body",
            "required": true,
            "type": "object"
          },
          {
            "name": "api-version",
            "in": "query",
            "required": true,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          },
          "default": {
            "type": "object"
          }
        }
      }
    }
  },
  "msdyn_flow_approvalresponses": {
    "tableId": "",
    "version": "",
    "primaryKey": "msdyn_flow_approvalresponseid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "office365users": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Connector",
    "apis": {
      "UpdateMyProfile": {
        "path": "/{connectionId}/codeless/v1.0/me",
        "method": "PATCH",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "body",
            "in": "body",
            "required": false,
            "type": "object"
          }
        ],
        "responseInfo": {
          "default": {
            "type": "void"
          }
        }
      },
      "MyProfile_V2": {
        "path": "/{connectionId}/codeless/v1.0/me",
        "method": "GET",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "$select",
            "in": "query",
            "required": false,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      },
      "UpdateMyPhoto": {
        "path": "/{connectionId}/codeless/v1.0/me/photo/$value",
        "method": "PUT",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "body",
            "in": "body",
            "required": true,
            "type": "string",
            "format": "binary"
          },
          {
            "name": "Content-Type",
            "in": "header",
            "required": true,
            "type": "string"
          }
        ],
        "responseInfo": {
          "default": {
            "type": "void"
          }
        }
      },
      "MyTrendingDocuments": {
        "path": "/{connectionId}/codeless/beta/me/insights/trending",
        "method": "GET",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "$filter",
            "in": "query",
            "required": false,
            "type": "string"
          },
          {
            "name": "extractSensitivityLabel",
            "in": "query",
            "required": false,
            "type": "boolean"
          },
          {
            "name": "fetchSensitivityLabelMetadata",
            "in": "query",
            "required": false,
            "type": "boolean"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      },
      "RelevantPeople": {
        "path": "/{connectionId}/users/{userId}/relevantpeople",
        "method": "GET",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "userId",
            "in": "path",
            "required": true,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          },
          "default": {
            "type": "void"
          }
        }
      },
      "MyProfile": {
        "path": "/{connectionId}/users/me",
        "method": "GET",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          },
          "202": {
            "type": "void"
          },
          "400": {
            "type": "void"
          },
          "401": {
            "type": "void"
          },
          "403": {
            "type": "void"
          },
          "500": {
            "type": "void"
          },
          "default": {
            "type": "void"
          }
        }
      },
      "UserProfile": {
        "path": "/{connectionId}/users/{userId}",
        "method": "GET",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "userId",
            "in": "path",
            "required": true,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          },
          "202": {
            "type": "void"
          },
          "400": {
            "type": "void"
          },
          "401": {
            "type": "void"
          },
          "403": {
            "type": "void"
          },
          "500": {
            "type": "void"
          },
          "default": {
            "type": "void"
          }
        }
      },
      "UserPhotoMetadata": {
        "path": "/{connectionId}/users/photo",
        "method": "GET",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "userId",
            "in": "query",
            "required": true,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          },
          "default": {
            "type": "void"
          }
        }
      },
      "UserPhoto": {
        "path": "/{connectionId}/users/photo/value",
        "method": "GET",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "userId",
            "in": "query",
            "required": true,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "string",
            "format": "binary"
          },
          "default": {
            "type": "void"
          }
        }
      },
      "Manager": {
        "path": "/{connectionId}/users/{userId}/manager",
        "method": "GET",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "userId",
            "in": "path",
            "required": true,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          },
          "202": {
            "type": "void"
          },
          "400": {
            "type": "void"
          },
          "401": {
            "type": "void"
          },
          "403": {
            "type": "void"
          },
          "500": {
            "type": "void"
          },
          "default": {
            "type": "void"
          }
        }
      },
      "DirectReports": {
        "path": "/{connectionId}/users/{userId}/directReports",
        "method": "GET",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "userId",
            "in": "path",
            "required": true,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "array"
          },
          "202": {
            "type": "void"
          },
          "400": {
            "type": "void"
          },
          "401": {
            "type": "void"
          },
          "403": {
            "type": "void"
          },
          "500": {
            "type": "void"
          },
          "default": {
            "type": "void"
          }
        }
      },
      "SearchUser": {
        "path": "/{connectionId}/users",
        "method": "GET",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "searchTerm",
            "in": "query",
            "required": false,
            "type": "string"
          },
          {
            "name": "top",
            "in": "query",
            "required": false,
            "type": "integer",
            "format": "int32"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "array"
          },
          "202": {
            "type": "void"
          },
          "400": {
            "type": "void"
          },
          "401": {
            "type": "void"
          },
          "403": {
            "type": "void"
          },
          "500": {
            "type": "void"
          },
          "default": {
            "type": "void"
          }
        }
      },
      "SearchUserV2": {
        "path": "/{connectionId}/v2/users",
        "method": "GET",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "searchTerm",
            "in": "query",
            "required": false,
            "type": "string"
          },
          {
            "name": "top",
            "in": "query",
            "required": false,
            "type": "integer",
            "format": "int32"
          },
          {
            "name": "isSearchTermRequired",
            "in": "query",
            "required": false,
            "type": "boolean"
          },
          {
            "name": "skipToken",
            "in": "query",
            "required": false,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          },
          "202": {
            "type": "void"
          },
          "400": {
            "type": "void"
          },
          "401": {
            "type": "void"
          },
          "403": {
            "type": "void"
          },
          "500": {
            "type": "void"
          },
          "default": {
            "type": "void"
          }
        }
      },
      "UserProfile_V2": {
        "path": "/{connectionId}/codeless/v1.0/users/{id}",
        "method": "GET",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "id",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "$select",
            "in": "query",
            "required": false,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      },
      "Manager_V2": {
        "path": "/{connectionId}/codeless/v1.0/users/{id}/manager",
        "method": "GET",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "id",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "$select",
            "in": "query",
            "required": false,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      },
      "DirectReports_V2": {
        "path": "/{connectionId}/codeless/v1.0/users/{id}/directReports",
        "method": "GET",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "id",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "$select",
            "in": "query",
            "required": false,
            "type": "string"
          },
          {
            "name": "$top",
            "in": "query",
            "required": false,
            "type": "integer",
            "format": "int32"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      },
      "UserPhoto_V2": {
        "path": "/{connectionId}/codeless/v1.0/users/{id}/photo/$value",
        "method": "GET",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "id",
            "in": "path",
            "required": true,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "string",
            "format": "binary"
          }
        }
      },
      "TrendingDocuments": {
        "path": "/{connectionId}/codeless/beta/users/{id}/insights/trending",
        "method": "GET",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "id",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "$filter",
            "in": "query",
            "required": false,
            "type": "string"
          },
          {
            "name": "extractSensitivityLabel",
            "in": "query",
            "required": false,
            "type": "boolean"
          },
          {
            "name": "fetchSensitivityLabelMetadata",
            "in": "query",
            "required": false,
            "type": "boolean"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      },
      "HttpRequest": {
        "path": "/{connectionId}/codeless/httprequest",
        "method": "POST",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "Uri",
            "in": "header",
            "required": true,
            "type": "string"
          },
          {
            "name": "Method",
            "in": "header",
            "required": true,
            "type": "string"
          },
          {
            "name": "Body",
            "in": "body",
            "required": false,
            "type": "string",
            "format": "binary"
          },
          {
            "name": "ContentType",
            "in": "header",
            "required": false,
            "type": "string"
          },
          {
            "name": "CustomHeader1",
            "in": "header",
            "required": false,
            "type": "string"
          },
          {
            "name": "CustomHeader2",
            "in": "header",
            "required": false,
            "type": "string"
          },
          {
            "name": "CustomHeader3",
            "in": "header",
            "required": false,
            "type": "string"
          },
          {
            "name": "CustomHeader4",
            "in": "header",
            "required": false,
            "type": "string"
          },
          {
            "name": "CustomHeader5",
            "in": "header",
            "required": false,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          },
          "default": {
            "type": "void"
          }
        }
      }
    }
  },
  "performcommonrequestofchecklistapproval": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Connector",
    "apis": {
      "Run": {
        "path": "/{connectionId}/triggers/manual/run",
        "method": "POST",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "input",
            "in": "body",
            "required": true,
            "type": "object"
          },
          {
            "name": "api-version",
            "in": "query",
            "required": true,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          },
          "default": {
            "type": "object"
          }
        }
      }
    }
  },
  "performcommonrequestofgateapproval": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Connector",
    "apis": {
      "Run": {
        "path": "/{connectionId}/triggers/manual/run",
        "method": "POST",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "input",
            "in": "body",
            "required": true,
            "type": "object"
          },
          {
            "name": "api-version",
            "in": "query",
            "required": true,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          },
          "default": {
            "type": "object"
          }
        }
      }
    }
  },
  "performrequestofchecklistapprovalcancellation": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Connector",
    "apis": {
      "Run": {
        "path": "/{connectionId}/triggers/manual/run",
        "method": "POST",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "input",
            "in": "body",
            "required": true,
            "type": "object"
          },
          {
            "name": "api-version",
            "in": "query",
            "required": true,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          },
          "default": {
            "type": "object"
          }
        }
      }
    }
  },
  "performrequestofgateapprovalcancellation": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Connector",
    "apis": {
      "Run": {
        "path": "/{connectionId}/triggers/manual/run",
        "method": "POST",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "input",
            "in": "body",
            "required": true,
            "type": "object"
          },
          {
            "name": "api-version",
            "in": "query",
            "required": true,
            "type": "string"
          }
        ],
        "responseInfo": {
          "202": {
            "type": "void"
          }
        }
      }
    }
  },
  "requestmodulepermission": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Connector",
    "apis": {
      "Run": {
        "path": "/{connectionId}/triggers/manual/run",
        "method": "POST",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "input",
            "in": "body",
            "required": true,
            "type": "object"
          },
          {
            "name": "api-version",
            "in": "query",
            "required": true,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          },
          "default": {
            "type": "object"
          }
        }
      }
    }
  },
  "requestpermissioncancellation": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Connector",
    "apis": {
      "Run": {
        "path": "/{connectionId}/triggers/manual/run",
        "method": "POST",
        "parameters": [
          {
            "name": "connectionId",
            "in": "path",
            "required": true,
            "type": "string"
          },
          {
            "name": "input",
            "in": "body",
            "required": true,
            "type": "object"
          },
          {
            "name": "api-version",
            "in": "query",
            "required": true,
            "type": "string"
          }
        ],
        "responseInfo": {
          "202": {
            "type": "void"
          }
        }
      }
    }
  },
  "roles": {
    "tableId": "",
    "version": "",
    "primaryKey": "roleid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "systemusers": {
    "tableId": "",
    "version": "",
    "primaryKey": "systemuserid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "teams": {
    "tableId": "",
    "version": "",
    "primaryKey": "teamid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "transactioncurrencies": {
    "tableId": "",
    "version": "",
    "primaryKey": "transactioncurrencyid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "updatemultiple": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "UpdateMultiple": {
        "path": "/api/data/v9.2/{entitySetName}/Microsoft.Dynamics.CRM.UpdateMultiple",
        "method": "POST",
        "parameters": [
          {
            "name": "entitySetName",
            "in": "path",
            "required": true,
            "type": "string",
            "format": "dataverse-entity-set-name"
          },
          {
            "name": "Targets",
            "in": "body",
            "required": true,
            "type": "array"
          }
        ],
        "responseInfo": {
          "204": {
            "type": "void"
          }
        }
      }
    }
  },
  "upsertmultiple": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "UpsertMultiple": {
        "path": "/api/data/v9.2/{entitySetName}/Microsoft.Dynamics.CRM.UpsertMultiple",
        "method": "POST",
        "parameters": [
          {
            "name": "entitySetName",
            "in": "path",
            "required": true,
            "type": "string",
            "format": "dataverse-entity-set-name"
          },
          {
            "name": "Targets",
            "in": "body",
            "required": true,
            "type": "array"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "vsb_aquisitionstatuses": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_aquisitionstatusid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_aquisitiontypes": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_aquisitiontypeid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_assumptionslocaltaxfrances": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_assumptionslocaltaxfranceid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_assumptionslocaltaxgermanies": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_assumptionslocaltaxgermanyid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_balancingprices": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_balancingpriceid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_basecases": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_basecaseid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_bopcontractsdevcocostses": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_bopcontractsdevcocostsid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_bopcontractspaymenttargetses": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_bopcontractspaymenttargetsid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_bopcontractsstandardassumptiondevcocostses": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_bopcontractsstandardassumptiondevcocostsid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_bopcontractsstandardassumptionses": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_bopcontractsstandardassumptionsid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_bopprojectscontractses": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_bopprojectscontractsid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_capexaccountlists": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_capexaccountlistid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_capexcommentses": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_capexcommentsid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_capexcosts": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_capexcostid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_capexprojectcontracts": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_capexprojectcontractid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_checklistcountryandtechnologies": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_checklistcountryandtechnologyid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_checklistdefaultapprovalses": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_checklistdefaultapprovalsid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_countries": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_countryid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_countryareas": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_countryareaid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_countryinflationprofiles": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_countryinflationprofileid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_customchoicevalues": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_customchoicevalueid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_devexcapexstandardassumptionses": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_devexcapexstandardassumptionsid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_devicecosts": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_devicecostid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_devicetypesinprojects": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_devicetypesinprojectid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_energyyields": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_energyyieldid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_estimationpriceinflations": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_estimationpriceinflationid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_fabricjobtypes": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_fabricjobtypeid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_fabricsyncjobs": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_fabricsyncjobid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_financingcategories": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_financingcategoryid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_financinginputs": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_financinginputid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_financinginputsrepaymentamounts": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_financinginputsrepaymentamountid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_financinginputstepupmarginses": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_financinginputstepupmarginsid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_generatorinprojects": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_generatorinprojectid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_generators": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_generatorid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_generatortypeinprojects": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_generatortypeinprojectid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_gridoperators": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_gridoperatorid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_hydrogentypeinprojects": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_hydrogentypeinprojectid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_inverters": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_inverterid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_invertertypeinprojects": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_invertertypeinprojectid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_landleaseallocationwtgs": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_landleaseallocationwtgid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_landleaseperiods": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_landleaseperiodid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_landleaseprojectcosts": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_landleaseprojectcostid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_landleasesubaccounts": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_landleasesubaccountid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_milestonesstandardassumptionses": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_milestonesstandardassumptionsid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_opexaccounts": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_opexaccountid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_opexlandleasestandardassumptionses": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_opexlandleasestandardassumptionsid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_opexprojectcosts": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_opexprojectcostid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_opexsubaccounts": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_opexsubaccountid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_permits": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_permitid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_projectchecklists": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_projectchecklistid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_projectchecklisttrackingnotes": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_projectchecklisttrackingnoteid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_projectdefaultapprovalses": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_projectdefaultapprovalsid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_projectdefaultchecklistses": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_projectdefaultchecklistsid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_projectmemberdescriptionses": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_projectmemberdescriptionsid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_projectmemberses": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_projectmembersid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_projectplannings": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_projectplanningid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_projectrevenues": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_projectrevenueid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_projects": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_projectid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_projectstates": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_projectstateid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_projectstatetrackingnotes": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_projectstatetrackingnoteid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_projectstatetrackings": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_projectstatetrackingid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_pvmodules": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_pvmoduleid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_pvmoduletypeinprojects": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_pvmoduletypeinprojectid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_pvnegativepriceses": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_pvnegativepricesid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_pvseasonalityvalueses": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_pvseasonalityvaluesid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_revenueindividualhedgevolumes": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_revenueindividualhedgevolumeid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_revenuesubaccounts": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_revenuesubaccountid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_shareholderentitiies": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_shareholderentitiyid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_spvdevcomappingcapexdevexes": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_spvdevcomappingcapexdevexid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_storagetypeinprojects": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_storagetypeinprojectid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_substationtypeinprojects": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_substationtypeinprojectid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_substructures": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_substructureid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vsb_substructuretypeinprojects": {
    "tableId": "",
    "version": "",
    "primaryKey": "vsb_substructuretypeinprojectid",
    "dataSourceType": "Dataverse",
    "apis": {}
  }
};
