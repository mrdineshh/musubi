package com.econz.crm.common.exception;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class DataIntegrityMessagesTest {

    @Test
    void deleteBlockedByAReferenceNamesBothSidesInPlainWords() {
        String msg = DataIntegrityMessages.explain("ERROR: update or delete on table \"companies\" violates foreign key constraint "
                + "\"contracts_company_id_fkey\" on table \"contracts\"\n  Detail: Key (id)=(...) is still referenced from table \"contracts\".");
        assertThat(msg).isEqualTo("This company cannot be removed because contracts still use it. "
                + "Delete or reassign those contracts first, then try again.");
        assertThat(msg).doesNotContain("fkey").doesNotContain("table");
    }

    @Test
    void unknownTablesStillReadAsWords() {
        String msg = DataIntegrityMessages.explain("update or delete on table \"product_skus\" violates foreign key constraint \"x\" on table \"some_new_table\"");
        assertThat(msg).startsWith("This product cannot be removed because some new table still use it.");
    }

    @Test
    void duplicatesMissingValuesAndOtherConflicts() {
        assertThat(DataIntegrityMessages.explain("duplicate key value violates unique constraint \"uq\"")).contains("already exists");
        assertThat(DataIntegrityMessages.explain("null value in column \"name\" violates not-null constraint")).contains("required value");
        assertThat(DataIntegrityMessages.explain("insert or update on table \"contracts\" violates foreign key constraint \"f\"")).contains("no longer exists");
        assertThat(DataIntegrityMessages.explain(null)).contains("conflicts with other records");
    }
}
