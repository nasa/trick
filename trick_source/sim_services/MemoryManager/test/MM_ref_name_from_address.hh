/*
PURPOSE: (Testing)
*/

struct UDT1 {
    double  x;
    UDT1*   udt_p;
    double* dbl_p;
};

struct UDT2 {
    UDT1   udt1_var;
    double x;
    UDT1*  udt_p;
    double* dbl_p;
};

struct UDT3 {
	int&    i_r;
	bool    bl;
	double& dbl_r;

        UDT3(int& i, bool b, double& d)
            : i_r(i)
            , bl(b)
            , dbl_r(d)
        {
        }
};


struct UDT4 {
	UDT3&  udt3_ref;
	bool*  bl_p;
	UDT2&  udt2_ref;
	double dbl;

        UDT4(UDT3& u3, bool* b, UDT2& u2, double d)
            : udt3_ref(u3)
            , bl_p(b)
            , udt2_ref(u2)
            , dbl(d)
        {
        }
};

struct UDT5 {
    double y;
    UDT2 udt2_2d_arr[3][4];
};
